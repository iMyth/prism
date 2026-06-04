/**
 * ApiRegistryService — manages registered legacy APIs.
 * Self-contained: manages its own in-memory cache and does NOT depend
 * on McpRouterService (avoids Fastify encapsulation issues).
 * Integration with MCP routes is handled in the route layer (mcp.js).
 */
import { buildInputSchema } from '../lib/schema-builder.js';

const COLLECTION = 'registered_apis';

const NAME_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
const NAMESPACE_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/;

export default class ApiRegistryService {
  constructor(fastify) {
    this.fastify = fastify;
    this.col = null;
    /** @type {Map<string, object>} in-memory cache of active API definitions */
    this.apis = new Map();
  }

  async init() {
    this.col = this.fastify.mongo.collection(COLLECTION);
    await this.col.createIndex({ name: 1 }, { unique: true });
    await this.col.createIndex({ namespace: 1 });
    await this.col.createIndex({ status: 1 });
    await this.col.createIndex({ tags: 1 });
  }

  /** Load all active APIs from MongoDB into memory */
  async load() {
    if (!this.col) await this.init();
    this.apis.clear();

    const docs = await this.col.find({ status: 'active' }).toArray();
    for (const doc of docs) {
      this.apis.set(doc.name, doc);
    }

    this.fastify.log.info(`Loaded ${this.apis.size} registered APIs`);
  }

  /** Register a new API definition */
  async register(definition, createdBy) {
    if (!this.col) await this.init();

    if (!NAME_PATTERN.test(definition.name)) {
      throw new Error('Invalid name: must match ^[a-z][a-z0-9_]{1,63}$');
    }

    // Validate namespace if provided
    const namespace = definition.namespace || 'default';
    if (!NAMESPACE_PATTERN.test(namespace)) {
      throw new Error('Invalid namespace: must match ^[a-z][a-z0-9_-]{0,63}$');
    }

    // Build input_schema: from raw schema (if provided) or from parameters array
    const input_schema = definition.input_schema
      ? buildInputSchema(definition.input_schema)
      : buildInputSchema(definition.parameters || []);

    const now = new Date().toISOString();
    const { created_at, ...setFields } = {
      name: definition.name,
      namespace,
      display_name: definition.display_name || definition.name,
      description: definition.description || '',
      endpoint: {
        url: definition.endpoint.url,
        method: (definition.endpoint.method || 'GET').toUpperCase(),
        timeout: definition.endpoint.timeout || 30000,
        content_type: definition.endpoint.content_type || 'application/json',
      },
      auth: definition.auth || { type: 'none', config: {} },
      parameters: definition.parameters || [],
      input_schema,
      response: definition.response || {},
      rate_limit: definition.rate_limit || { requests_per_minute: 0, requests_per_day: 0 },
      circuit_breaker: definition.circuit_breaker || { failure_threshold: 50, recovery_timeout: 30000 },
      roles: definition.roles || ['developer'],
      tags: definition.tags || [],
      category: definition.category || '',
      status: definition.status || 'active',
      created_by: createdBy || 'admin',
      created_at: now,
      updated_at: now,
    };

    const doc = { ...setFields, created_at: now };

    // Upsert: $set updates existing fields, $setOnInsert only on first insert
    await this.col.updateOne(
      { name: definition.name },
      { $set: setFields, $setOnInsert: { created_at: now } },
      { upsert: true },
    );

    // Update cache
    this.apis.set(doc.name, doc);

    this.fastify.log.info(`Registered API: ${doc.name} (${doc.endpoint.method} ${doc.endpoint.url})`);
    return doc;
  }

  /** List APIs with optional filters */
  async list({ status, tag, category, namespace } = {}) {
    if (!this.col) await this.init();

    const query = {};
    if (status) query.status = status;
    if (tag) query.tags = tag;
    if (category) query.category = category;
    if (namespace) query.namespace = namespace;

    return this.col.find(query).sort({ updated_at: -1 }).toArray();
  }

  /** Get a single API by name */
  async get(name) {
    if (!this.col) await this.init();
    return this.col.findOne({ name });
  }

  /** Update an existing API definition */
  async update(name, patch) {
    if (!this.col) await this.init();

    const existing = await this.col.findOne({ name });
    if (!existing) return null;

    const merged = { ...existing, ...patch, name }; // name is immutable

    // Rebuild input_schema if parameters or input_schema changed
    if (patch.input_schema) {
      merged.input_schema = buildInputSchema(patch.input_schema);
    } else if (patch.parameters) {
      merged.input_schema = buildInputSchema(patch.parameters);
    }

    merged.updated_at = new Date().toISOString();

    await this.col.updateOne({ name }, { $set: merged });

    // Update cache
    if (merged.status === 'active') {
      this.apis.set(name, merged);
    } else {
      this.apis.delete(name);
    }

    return merged;
  }

  /** Remove an API definition */
  async remove(name) {
    if (!this.col) await this.init();

    const result = await this.col.deleteOne({ name });
    this.apis.delete(name);

    return result.deletedCount > 0;
  }

  /** Get API tools visible to a user based on roles */
  getToolsForUser(userRoles) {
    const tools = [];
    for (const [, api] of this.apis) {
      if (this._hasAccess(api, userRoles)) {
        const ns = api.namespace || 'default';
        const qualifiedName = ns === 'default' ? api.name : `${ns}.${api.name}`;
        tools.push({
          name: qualifiedName,
          description: api.description,
          inputSchema: api.input_schema,
          source: 'api',
          namespace: ns,
          tags: api.tags,
          category: api.category,
        });
      }
    }
    return tools;
  }

  /** Check if a tool name belongs to a registered API (supports namespaced names) */
  isApiTool(toolName) {
    if (this.apis.has(toolName)) return true;
    // Check namespaced: "namespace.name" → lookup by raw name
    const dotIdx = toolName.indexOf('.');
    if (dotIdx > 0) {
      const rawName = toolName.slice(dotIdx + 1);
      return this.apis.has(rawName);
    }
    return false;
  }

  /** Resolve a possibly namespaced tool name to the raw API name */
  resolveToolName(toolName) {
    if (this.apis.has(toolName)) return toolName;
    const dotIdx = toolName.indexOf('.');
    if (dotIdx > 0) {
      const rawName = toolName.slice(dotIdx + 1);
      if (this.apis.has(rawName)) return rawName;
    }
    return null;
  }

  /** Check if user has access based on role intersection */
  _hasAccess(api, userRoles) {
    if (!api.roles || api.roles.length === 0) return true;
    if (!userRoles || userRoles.length === 0) return false;
    // admin role has access to all tools
    if (userRoles.includes('admin')) return true;
    return api.roles.some((r) => userRoles.includes(r));
  }

  /** Get a cached API definition (for executor) */
  getApi(name) {
    return this.apis.get(name) || null;
  }
}
