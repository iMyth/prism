/**
 * ToolEngine — converts OpenAPI specs into AI SDK tools.
 *
 * Replaces the YAML-based API registry. Workflow:
 *   1. Import an OpenAPI spec via POST /api/tools/import or CLI
 *   2. Engine parses operations → generates Zod schemas (via z.fromJSONSchema)
 *   3. At runtime, exposes tools as AI SDK `ToolSet` for streamText/generateText
 *   4. Tool execution = HTTP call to the internal service endpoint
 *
 * MongoDB collection: `openapi_specs`
 */
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Collection, Db } from 'mongodb';
import type { ToolSet } from 'ai';

// ── Types ──────────────────────────────────────────────────────────

interface OpenApiOperation {
  operationId: string;
  method: string;
  path: string;
  summary: string;
  description: string;
  tags: string[];
  parameters: any[];         // OpenAPI parameter objects
  requestBody: any;          // OpenAPI requestBody object
  baseUrl: string;           // Server URL from spec
}

interface OpenApiSpecDoc {
  _id?: any;
  name: string;
  spec_url: string;
  spec: any;                 // Raw OpenAPI document
  operations: OpenApiOperation[];
  base_url: string;
  auth: { type: string; config: Record<string, any> };
  status: 'active' | 'inactive';
  roles: string[];
  imported_at: string;
  updated_at: string;
}

// ── Engine ─────────────────────────────────────────────────────────

export class ToolEngine {
  private col: Collection<OpenApiSpecDoc> | null = null;
  private specs = new Map<string, OpenApiSpecDoc>();
  private tools = new Map<string, { op: OpenApiOperation; zodSchema: z.ZodTypeAny; spec: OpenApiSpecDoc }>();

  constructor(private fastify: FastifyInstance) {}

  async init(): Promise<void> {
    const db = this.fastify.mongo as unknown as Db;
    this.col = db.collection<OpenApiSpecDoc>('openapi_specs');
    await this.col.createIndex({ name: 1 }, { unique: true });
    await this.col.createIndex({ status: 1 });
  }

  /** Load all active specs from MongoDB and build tool cache. */
  async load(): Promise<void> {
    if (!this.col) await this.init();
    this.specs.clear();
    this.tools.clear();

    const docs = await this.col!.find({ status: 'active' }).toArray();
    for (const doc of docs) {
      this.specs.set(doc.name, doc);
      this.registerTools(doc);
    }

    this.fastify.log.info(`[ToolEngine] loaded ${this.specs.size} specs, ${this.tools.size} tools`);
  }

  /** Import an OpenAPI spec from a URL or inline document. */
  async importSpec(params: {
    name: string;
    specUrl?: string;
    specDoc?: any;
    auth?: { type: string; config: Record<string, any> };
    roles?: string[];
  }): Promise<OpenApiSpecDoc> {
    if (!this.col) await this.init();

    let specDoc: any;
    if (params.specDoc) {
      specDoc = params.specDoc;
    } else if (params.specUrl) {
      const resp = await fetch(params.specUrl);
      if (!resp.ok) throw new Error(`Failed to fetch spec from ${params.specUrl}: ${resp.status}`);
      specDoc = await resp.json();
    } else {
      throw new Error('Either specUrl or specDoc is required');
    }

    const operations = this.extractOperations(specDoc);
    const baseUrl = this.extractBaseUrl(specDoc);

    const now = new Date().toISOString();
    const { imported_at, ...setFields } = {
      name: params.name,
      spec_url: params.specUrl || '',
      spec: specDoc,
      operations,
      base_url: baseUrl,
      auth: params.auth || { type: 'none', config: {} },
      status: 'active' as const,
      roles: params.roles || ['developer'],
      imported_at: now,
      updated_at: now,
    };

    const doc: OpenApiSpecDoc = { ...setFields, imported_at: now };

    await this.col!.updateOne(
      { name: params.name },
      { $set: setFields, $setOnInsert: { imported_at: now } },
      { upsert: true },
    );

    this.specs.set(params.name, doc);
    this.registerTools(doc);

    this.fastify.log.info(`[ToolEngine] imported spec "${params.name}" with ${operations.length} operations`);
    return doc;
  }

  /** List imported specs. */
  async list(): Promise<OpenApiSpecDoc[]> {
    if (!this.col) await this.init();
    return this.col!.find().sort({ updated_at: -1 }).toArray();
  }

  /** Get a spec by name. */
  async get(name: string): Promise<OpenApiSpecDoc | null> {
    return this.specs.get(name) || null;
  }

  /** Remove a spec. */
  async remove(name: string): Promise<boolean> {
    if (!this.col) await this.init();
    const result = await this.col!.deleteOne({ name });
    if (result.deletedCount) {
      // Remove associated tools
      for (const [toolName, entry] of this.tools) {
        if (entry.spec.name === name) this.tools.delete(toolName);
      }
      this.specs.delete(name);
    }
    return (result.deletedCount ?? 0) > 0;
  }

  /** Convert loaded tools to AI SDK ToolSet format, filtered by user scope. */
  toAISdkTools(userScopes: string[]): ToolSet {
    const result: Record<string, any> = {};
    const hasAll = userScopes.includes('*');

    for (const [name, entry] of this.tools) {
      if (!hasAll && !userScopes.includes(entry.spec.name)) continue;

      result[name] = {
        description: entry.op.summary || entry.op.description || `Call ${entry.op.method} ${entry.op.path}`,
        parameters: entry.zodSchema,
        execute: async (args: any) => {
          return this.executeTool(name, args);
        },
      };
    }

    return result;
  }

  /** Get tool list in MCP format (for tools/list JSON-RPC). */
  getMcpTools(userScopes: string[]): Array<{ name: string; description: string; inputSchema: any }> {
    const hasAll = userScopes.includes('*');
    const result: Array<{ name: string; description: string; inputSchema: any }> = [];

    for (const [name, entry] of this.tools) {
      if (!hasAll && !userScopes.includes(entry.spec.name)) continue;

      let inputSchema: any = { type: 'object' };
      try {
        inputSchema = z.toJSONSchema(entry.zodSchema);
      } catch {
        // fallback to empty object schema
      }

      result.push({
        name,
        description: entry.op.summary || entry.op.description || `Call ${entry.op.method} ${entry.op.path}`,
        inputSchema,
      });
    }

    return result;
  }

  /** Check if a tool name belongs to the engine. */
  hasTool(name: string): boolean {
    return this.tools.has(name);
  }

  /** Execute a tool by calling the internal REST endpoint. */
  async executeTool(name: string, args: Record<string, any>): Promise<any> {
    const entry = this.tools.get(name);
    if (!entry) throw new Error(`Tool not found: ${name}`);

    const { op, spec } = entry;
    let url = `${spec.base_url}${op.path}`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    let method = op.method.toUpperCase();

    // Substitute path parameters
    for (const param of op.parameters) {
      if (param.in === 'path' && args[param.name] !== undefined) {
        url = url.replace(`{${param.name}}`, encodeURIComponent(String(args[param.name])));
      }
    }

    // Append query parameters
    const queryParams = op.parameters
      .filter((p: any) => p.in === 'query' && args[p.name] !== undefined)
      .map((p: any) => `${encodeURIComponent(p.name)}=${encodeURIComponent(String(args[p.name]))}`);
    if (queryParams.length) {
      url += `?${queryParams.join('&')}`;
    }

    // Apply auth
    this.applyAuth(headers, spec.auth);

    // Build request body (for POST/PUT/PATCH)
    let body: string | undefined;
    if (['POST', 'PUT', 'PATCH'].includes(method)) {
      if (op.requestBody) {
        body = JSON.stringify(args);
      } else {
        // No request body schema defined — send args as JSON body
        body = JSON.stringify(args);
      }
    }

    this.fastify.log.info(`[ToolEngine] executing ${name}: ${method} ${url}`);

    const resp = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(30_000) });

    if (!resp.ok) {
      const errorText = await resp.text().catch(() => 'unknown error');
      throw new Error(`Tool "${name}" failed (${resp.status}): ${errorText.slice(0, 500)}`);
    }

    const contentType = resp.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      return resp.json();
    }
    return { text: await resp.text() };
  }

  // ── Private ────────────────────────────────────────────────────────

  private registerTools(doc: OpenApiSpecDoc): void {
    for (const op of doc.operations) {
      const toolName = op.operationId || `${op.method}_${op.path.replace(/\W+/g, '_')}`;
      const zodSchema = this.buildZodSchema(op);
      this.tools.set(toolName, { op, zodSchema, spec: doc });
    }
  }

  private buildZodSchema(op: OpenApiOperation): z.ZodTypeAny {
    const properties: Record<string, z.ZodTypeAny> = {};
    const required: string[] = [];

    // Path + query parameters → flat object properties
    for (const param of op.parameters) {
      const paramSchema = param.schema || { type: 'string' };
      let zodField = this.jsonSchemaToZod(paramSchema);
      if (param.description) {
        zodField = zodField.describe(param.description);
      }
      properties[param.name] = zodField;
      if (param.required) required.push(param.name);
    }

    // Request body → merge its schema properties
    if (op.requestBody) {
      const content = op.requestBody.content;
      const jsonContent = content?.['application/json'];
      if (jsonContent?.schema) {
        const bodySchema = jsonContent.schema;
        if (bodySchema.type === 'object' && bodySchema.properties) {
          for (const [key, propSchema] of Object.entries(bodySchema.properties)) {
            let zodField = this.jsonSchemaToZod(propSchema as any);
            if ((propSchema as any).description) {
              zodField = zodField.describe((propSchema as any).description);
            }
            properties[key] = zodField;
          }
          if (bodySchema.required) {
            required.push(...(bodySchema.required as string[]));
          }
        } else {
          // Non-object body schema — wrap as "body" property
          properties['body'] = this.jsonSchemaToZod(bodySchema);
          if (op.requestBody.required) required.push('body');
        }
      }
    }

    // Build final object schema
    let objSchema = z.object(properties);
    if (required.length > 0) {
      // Mark required fields — optional fields get .optional()
      const shapeWithRequired: Record<string, z.ZodTypeAny> = {};
      for (const [key, field] of Object.entries(properties)) {
        shapeWithRequired[key] = required.includes(key) ? field : field.optional();
      }
      objSchema = z.object(shapeWithRequired);
    }

    return objSchema;
  }

  /** Convert a JSON Schema object to a Zod schema. */
  private jsonSchemaToZod(schema: any): z.ZodTypeAny {
    if (!schema) return z.any();

    try {
      return z.fromJSONSchema(schema);
    } catch {
      // Fallback for complex schemas that fromJSONSchema can't handle
      return this.jsonSchemaToZodManual(schema);
    }
  }

  /** Manual fallback converter for schemas that z.fromJSONSchema can't handle. */
  private jsonSchemaToZodManual(schema: any): z.ZodTypeAny {
    if (!schema) return z.any();

    switch (schema.type) {
      case 'string': {
        if (schema.enum) return z.enum(schema.enum as [string, ...string[]]);
        let s = z.string();
        if (schema.minLength) s = s.min(schema.minLength);
        if (schema.maxLength) s = s.max(schema.maxLength);
        if (schema.pattern) s = s.regex(new RegExp(schema.pattern));
        return s;
      }
      case 'number':
      case 'integer': {
        let n = schema.type === 'integer' ? z.number().int() : z.number();
        if (schema.minimum !== undefined) n = n.min(schema.minimum);
        if (schema.maximum !== undefined) n = n.max(schema.maximum);
        return n;
      }
      case 'boolean':
        return z.boolean();
      case 'array':
        return z.array(this.jsonSchemaToZodManual(schema.items || {}));
      case 'object': {
        if (!schema.properties) return z.record(z.string(), z.any());
        const shape: Record<string, z.ZodTypeAny> = {};
        for (const [key, prop] of Object.entries(schema.properties)) {
          const field = this.jsonSchemaToZodManual(prop as any);
          shape[key] = (schema.required || []).includes(key) ? field : field.optional();
        }
        return z.object(shape);
      }
      default:
        return z.any();
    }
  }

  private extractOperations(spec: any): OpenApiOperation[] {
    const ops: OpenApiOperation[] = [];
    const paths = spec.paths || {};

    for (const [path, pathItem] of Object.entries(paths)) {
      for (const method of ['get', 'post', 'put', 'delete', 'patch']) {
        const operation = (pathItem as any)[method];
        if (!operation) continue;

        ops.push({
          operationId: operation.operationId || `${method}_${path.replace(/\W+/g, '_')}`,
          method: method.toUpperCase(),
          path,
          summary: operation.summary || '',
          description: operation.description || '',
          tags: operation.tags || [],
          parameters: [...(pathItem as any).parameters || [], ...(operation.parameters || [])],
          requestBody: operation.requestBody,
          baseUrl: this.extractBaseUrl(spec),
        });
      }
    }

    return ops;
  }

  private extractBaseUrl(spec: any): string {
    if (spec.servers && spec.servers.length > 0) {
      return spec.servers[0].url;
    }
    // Swagger 2.0 fallback
    if (spec.host) {
      const scheme = spec.schemes?.[0] || 'https';
      const basePath = spec.basePath || '';
      return `${scheme}://${spec.host}${basePath}`;
    }
    return 'http://localhost';
  }

  private applyAuth(headers: Record<string, string>, auth: { type: string; config: Record<string, any> }): void {
    switch (auth.type) {
      case 'bearer':
        headers['Authorization'] = `Bearer ${auth.config.token}`;
        break;
      case 'api_key':
        headers[auth.config.headerName || 'X-API-Key'] = auth.config.apiKey;
        break;
      case 'basic':
        headers['Authorization'] = `Basic ${Buffer.from(`${auth.config.username}:${auth.config.password}`).toString('base64')}`;
        break;
      case 'none':
      default:
        break;
    }
  }
}
