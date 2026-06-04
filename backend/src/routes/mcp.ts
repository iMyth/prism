/**
 * MCP Streamable HTTP Server — powered by @modelcontextprotocol/sdk (V1).
 *
 * Uses the official McpServer class + StreamableHTTPServerTransport for
 * full protocol compliance (session management, Streamable HTTP transport).
 *
 * Exposes registered Legacy APIs + OpenAPI tools as MCP tools.
 * Also keeps simplified REST endpoints for internal/frontend use.
 *
 * Migration note: when V2 SDK is stable, swap imports:
 *   - McpServer from '@modelcontextprotocol/server'
 *   - NodeStreamableHTTPServerTransport from '@modelcontextprotocol/node'
 *   - server.tool() → server.registerTool()
 */
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

// Transport store keyed by session ID
const transports = new Map<string, StreamableHTTPServerTransport>();

export default async function mcpRoutes(fastify: FastifyInstance) {
  const registry = () => fastify.apiRegistry;
  const executor = () => fastify.apiExecutor;
  const toolEngine = () => fastify.toolEngine;

  /**
   * Create an McpServer instance with all available tools registered.
   * Called once per session (stateful) or per request (stateless).
   */
  function createMcpServer(userScopes: string[] = ['*'], userRoles: string[] = ['admin']) {
    const server = new McpServer({
      name: 'ai-gateway',
      version: '1.0.0',
    });

    // Register legacy API tools
    const hasAllScopes = userScopes.includes('*');
    for (const [name, api] of registry().apis) {
      if (!hasAllScopes && !userScopes.includes(name) && !userScopes.includes(`${(api as any).namespace || 'default'}.*`)) continue;
      if (!registry()._hasAccess(api, userRoles)) continue;

      const def = api as any;
      const ns = def.namespace || 'default';
      const qualifiedName = ns === 'default' ? name : `${ns}.${name}`;

      // Build Zod schema from input_schema
      let zodSchema: Record<string, z.ZodTypeAny> = {};
      try {
        const jsonSchema = def.input_schema || { type: 'object', properties: {} };
        const properties = jsonSchema.properties || {};
        const required = jsonSchema.required || [];

        for (const [key, prop] of Object.entries(properties) as [string, any][]) {
          let field = toZodField(prop);
          if (prop.description) field = field.describe(prop.description);
          if (!required.includes(key)) field = field.optional();
          zodSchema[key] = field;
        }
      } catch {
        zodSchema = {};
      }

      server.registerTool(
        qualifiedName,
        {
          description: def.description || `API tool: ${qualifiedName}`,
          inputSchema: zodSchema,
        },
        async (args) => {
          const result = await executor().execute(name, args, {
            id: 'mcp-client',
            roles: userRoles,
            scopes: { apis: userScopes },
          });
          // Ensure content type literals are correct
          return {
            content: (result.content || []).map((c: any) => ({
              type: 'text' as const,
              text: String(c.text ?? ''),
            })),
            isError: result.isError,
          };
        },
      );
    }

    // Register OpenAPI tools from ToolEngine
    if (toolEngine()) {
      const mcpTools = toolEngine().getMcpTools(userScopes);
      for (const tool of mcpTools) {
        // Avoid name collision with legacy tools
        if (registry().isApiTool(tool.name)) continue;

        let zodSchema: Record<string, z.ZodTypeAny> = {};
        try {
          const properties = tool.inputSchema?.properties || {};
          const required = tool.inputSchema?.required || [];
          for (const [key, prop] of Object.entries(properties) as [string, any][]) {
            let field = toZodField(prop);
            if (prop.description) field = field.describe(prop.description);
            if (!required.includes(key)) field = field.optional();
            zodSchema[key] = field;
          }
        } catch {
          zodSchema = {};
        }

        server.registerTool(
          tool.name,
          {
            description: tool.description || `OpenAPI tool: ${tool.name}`,
            inputSchema: zodSchema,
          },
          async (args) => {
            const result = await toolEngine().executeTool(tool.name, args);
            return {
              content: [{ type: 'text' as const, text: typeof result === 'string' ? result : JSON.stringify(result) }],
            };
          },
        );
      }
    }

    return server;
  }

  // ===== MCP Streamable HTTP endpoint (official protocol) =====

  fastify.post('/api/mcp', {
    preHandler: [fastify.authenticate],
    handler: async (request: FastifyRequest, reply: FastifyReply) => {
      const userScopes = request.user?.scopes?.apis || ['*'];
      const userRoles = request.user?.roles || ['admin'];

      // Check for existing session
      const sessionId = request.headers['mcp-session-id'] as string | undefined;

      if (sessionId && transports.has(sessionId)) {
        // Existing session — route to its transport
        const transport = transports.get(sessionId)!;
        reply.hijack();
        await transport.handleRequest(request.raw, reply.raw, request.body as any);
        return reply;
      }

      // If client sends a session ID we don't know about, reject
      if (sessionId && !transports.has(sessionId)) {
        return reply.code(400).send({
          jsonrpc: '2.0',
          error: { code: -32000, message: 'Bad Request: Server not initialized' },
          id: null,
        });
      }

      // New session (no session ID header) — create server + transport
      const mcpServer = createMcpServer(userScopes, userRoles);

      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => crypto.randomUUID(),
      });

      // Track session cleanup
      transport.onclose = () => {
        const sid = transport.sessionId;
        if (sid) {
          transports.delete(sid);
          fastify.log.info(`[MCP] session ${sid} closed`);
        }
      };

      await mcpServer.connect(transport);

      // handleRequest will process the initialize message and assign sessionId
      reply.hijack();
      await transport.handleRequest(request.raw, reply.raw, request.body as any);

      // Store transport AFTER handleRequest so sessionId is set
      if (transport.sessionId) {
        transports.set(transport.sessionId, transport);
        fastify.log.info(`[MCP] new session ${transport.sessionId} for user ${request.user?.id}`);
      }

      return reply;
    },
  });

  // Handle GET for SSE streaming (server → client notifications)
  fastify.get('/api/mcp', {
    preHandler: [fastify.authenticate],
    handler: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = request.headers['mcp-session-id'] as string | undefined;

      if (!sessionId || !transports.has(sessionId)) {
        return reply.code(400).send({
          jsonrpc: '2.0',
          error: { code: -32600, message: 'No active session. Send an initialize request first via POST.' },
          id: null,
        });
      }

      const transport = transports.get(sessionId)!;
      reply.hijack();
      await transport.handleRequest(request.raw, reply.raw);
      return reply;
    },
  });

  // Handle DELETE for session termination
  fastify.delete('/api/mcp', {
    preHandler: [fastify.authenticate],
    handler: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = request.headers['mcp-session-id'] as string | undefined;

      if (!sessionId || !transports.has(sessionId)) {
        return reply.code(404).send({ error: 'Session not found' });
      }

      const transport = transports.get(sessionId)!;
      await transport.close();
      transports.delete(sessionId);

      fastify.log.info(`[MCP] session ${sessionId} terminated by client`);
      return reply.code(200).send({ message: 'Session terminated' });
    },
  });

  // ===== Simplified REST endpoints (for internal/frontend use) =====

  fastify.get('/api/mcp/tools', {
    preHandler: [fastify.authenticate],
    handler: async (request: FastifyRequest) => {
      const userRoles = request.user?.roles || [];
      const userScopes = request.user?.scopes?.apis || ['*'];

      const legacyTools = registry().getToolsForUser(userRoles);
      const openApiTools = toolEngine()?.getMcpTools(userScopes) || [];

      return [...legacyTools, ...openApiTools];
    },
  });

  fastify.post('/api/mcp/call', {
    preHandler: [fastify.authenticate],
    schema: {
      body: {
        type: 'object',
        required: ['tool'],
        properties: {
          tool: { type: 'string' },
          arguments: { type: 'object' },
        },
      },
    },
    handler: async (request: FastifyRequest, reply: FastifyReply) => {
      const { tool, arguments: args = {} } = request.body as { tool: string; arguments?: Record<string, any> };

      // Resolve namespaced tool name (e.g. "hr.get_employee" → "get_employee")
      const resolvedName = registry().resolveToolName(tool);

      // Check legacy registry first
      if (resolvedName) {
        try {
          const result = await executor().execute(resolvedName, args, request.user);
          return reply.send({ jsonrpc: '2.0', result });
        } catch (err: any) {
          return reply.code(502).send({ error: `Tool "${tool}" call failed: ${err.message}` });
        }
      }

      // Then check OpenAPI tools
      if (toolEngine()?.hasTool(tool)) {
        try {
          const result = await toolEngine().executeTool(tool, args);
          return reply.send({ jsonrpc: '2.0', result: { content: [{ type: 'text', text: JSON.stringify(result) }] } });
        } catch (err: any) {
          return reply.code(502).send({ error: `Tool "${tool}" call failed: ${err.message}` });
        }
      }

      return reply.code(404).send({ error: `Tool not found: "${tool}"` });
    },
  });

  // Cleanup on server close
  fastify.addHook('onClose', async () => {
    for (const [id, transport] of transports) {
      await transport.close().catch(() => {});
      fastify.log.info(`[MCP] cleanup: closed session ${id}`);
    }
    transports.clear();
  });
}

/**
 * Convert a JSON Schema property to a basic Zod field.
 * Keeps it simple — complex schemas fall back to z.any().
 */
function toZodField(prop: any): z.ZodTypeAny {
  if (!prop) return z.any();

  switch (prop.type) {
    case 'string':
      if (prop.enum) return z.enum(prop.enum as [string, ...string[]]);
      return z.string();
    case 'number':
    case 'integer':
      return z.number();
    case 'boolean':
      return z.boolean();
    case 'array':
      return z.array(toZodField(prop.items || {}));
    case 'object':
      return z.record(z.string(), z.any());
    default:
      return z.any();
  }
}
