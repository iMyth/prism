/**
 * MCP Streamable HTTP Server endpoint.
 * Implements the MCP JSON-RPC protocol so that registered legacy APIs
 * can be used as MCP tools by any standard MCP client
 * (Claude Desktop, Cursor, AI SDK, etc.)
 *
 * Protocol flow:
 *   POST /api/mcp  (JSON-RPC)
 *     → initialize        (handshake, returns serverInfo + capabilities)
 *     → notifications/initialized  (client confirms init)
 *     → tools/list        (returns all registered API tools)
 *     → tools/call        (executes a registered API)
 *
 * Also keeps the simplified REST endpoints for internal use:
 *   GET  /api/mcp/tools   — list tools
 *   POST /api/mcp/call    — call a tool (legacy REST proxy)
 */

const MCP_PROTOCOL_VERSION = '2024-11-05';
const SERVER_INFO = {
  name: 'ai-gateway',
  version: '1.0.0',
};

export default async function mcpRoutes(fastify) {
  const registry = () => fastify.apiRegistry;
  const executor = () => fastify.apiExecutor;

  // ===== Full MCP Streamable HTTP endpoint =====
  // Handles JSON-RPC requests per the MCP spec

  fastify.post('/api/mcp', {
    preHandler: [fastify.authenticate],
    handler: async (request, reply) => {
      const body = request.body;

      // Handle batch requests
      if (Array.isArray(body)) {
        const results = [];
        for (const msg of body) {
          const res = await handleJsonRpc(fastify, msg, request.user);
          if (res) results.push(res);
        }
        return reply.send(results.length ? results : undefined);
      }

      // Single request
      const result = await handleJsonRpc(fastify, body, request.user);
      if (!result) {
        // Notification (no id) — return 202 Accepted with no body
        return reply.code(202).send();
      }
      return reply.send(result);
    },
  });

  // Also support GET for SSE (server-to-client streaming, optional)
  fastify.get('/api/mcp', {
    handler: async (request, reply) => {
      return reply.code(405).send({
        jsonrpc: '2.0',
        error: { code: -32600, message: 'Use POST for JSON-RPC requests' },
        id: null,
      });
    },
  });

  // ===== Simplified REST endpoints (for internal/frontend use) =====

  fastify.get('/api/mcp/tools', {
    preHandler: [fastify.authenticate],
    handler: async (request) => {
      const userRoles = request.user.roles;
      return registry().getToolsForUser(userRoles);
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
    handler: async (request, reply) => {
      const { tool, arguments: args = {} } = request.body;

      if (!registry().isApiTool(tool)) {
        return reply.code(404).send({ error: `Tool not found: "${tool}"` });
      }

      try {
        const result = await executor().execute(tool, args, request.user);
        return reply.send({ jsonrpc: '2.0', result });
      } catch (err) {
        fastify.log.error(`MCP call error for tool "${tool}": ${err.message}`);
        return reply.code(502).send({
          error: `Tool "${tool}" call failed: ${err.message}`,
          tool,
        });
      }
    },
  });
}

/**
 * Handle a single JSON-RPC message.
 * Returns a JSON-RPC response object, or null for notifications.
 */
async function handleJsonRpc(fastify, msg, user) {
  const registry = () => fastify.apiRegistry;
  const executor = () => fastify.apiExecutor;

  const { jsonrpc, method, params, id } = msg || {};

  if (jsonrpc !== '2.0') {
    return errorResponse(id, -32600, 'Invalid JSON-RPC version');
  }

  switch (method) {
    // ── Handshake ──────────────────────────────────────────────

    case 'initialize': {
      return successResponse(id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: SERVER_INFO,
      });
    }

    case 'notifications/initialized': {
      // Client notification, no response needed
      return null;
    }

    // ── Tools ──────────────────────────────────────────────────

    case 'tools/list': {
      // Filter tools by user scopes
      const userScopes = user?.scopes?.apis || ['*'];
      const hasAll = userScopes.includes('*');
      const allTools = [];
      for (const [, api] of registry().apis) {
        if (hasAll || userScopes.includes(api.name)) {
          allTools.push({
            name: api.name,
            description: api.description,
            inputSchema: api.input_schema,
          });
        }
      }
      return successResponse(id, { tools: allTools });
    }

    case 'tools/call': {
      const { name, arguments: args } = params || {};
      if (!name) {
        return errorResponse(id, -32602, 'Missing tool name');
      }

      if (!registry().isApiTool(name)) {
        return successResponse(id, {
          content: [{ type: 'text', text: `Tool not found: "${name}"` }],
          isError: true,
        });
      }

      try {
        // Use IP as fallback identity for rate limiting
        const result = await executor().execute(name, args || {}, user || { id: 'mcp-client', roles: ['admin'] });
        return successResponse(id, result);
      } catch (err) {
        fastify.log.error(`MCP tools/call error: ${name}: ${err.message}`);
        return successResponse(id, {
          content: [{ type: 'text', text: err.message }],
          isError: true,
        });
      }
    }

    // ── Ping ───────────────────────────────────────────────────

    case 'ping': {
      return successResponse(id, {});
    }

    // ── Unknown ────────────────────────────────────────────────

    default: {
      return errorResponse(id, -32601, `Method not found: ${method}`);
    }
  }
}

function successResponse(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function errorResponse(id, code, message) {
  return {
    jsonrpc: '2.0',
    id,
    error: { code, message },
  };
}
