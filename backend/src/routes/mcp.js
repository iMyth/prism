import McpRouterService from '../services/mcp-router.js';
import { callTool } from '../services/mcp-client.js';

export default async function mcpRoutes(fastify) {
  const mcpRouter = new McpRouterService(fastify);

  await mcpRouter.load();
  fastify.decorate('mcpRouter', mcpRouter);

  // ===== Discovery =====

  fastify.get('/api/mcp/servers', {
    preHandler: [fastify.authenticate],
    handler: async () => mcpRouter.listAll(),
  });

  fastify.get('/api/mcp/tools', {
    preHandler: [fastify.authenticate],
    handler: async (request) => mcpRouter.discoverAll(request.user.roles),
  });

  fastify.get('/api/mcp/servers/:name', {
    preHandler: [fastify.authenticate],
    handler: async (request, reply) => {
      const server = mcpRouter.get(request.params.name);
      if (!server) return reply.code(404).send({ error: 'Server not found' });
      return server;
    },
  });

  // ===== Admin =====

  // POST /api/admin/mcp/servers - register MCP server, auto-discover tools
  fastify.post('/api/admin/mcp/servers', {
    preHandler: [fastify.authenticate],
    schema: {
      body: {
        type: 'object',
        required: ['name', 'url'],
        properties: {
          name: { type: 'string' },
          url: { type: 'string', format: 'uri' },
          description: { type: 'string' },
          roles: { type: 'array', items: { type: 'string' } },
          headers: { type: 'object' },
        },
      },
    },
    handler: async (request, reply) => {
      const config = { ...request.body, status: 'unknown' };
      await mcpRouter.register(config);

      // Auto-discover tools in background
      mcpRouter.discover(config.name).catch((err) =>
        fastify.log.error(`MCP discover failed for ${config.name}: ${err.message}`)
      );

      return reply.code(201).send({ message: 'MCP server registered', name: config.name });
    },
  });

  // PUT /api/admin/mcp/servers/:name - update server config
  fastify.put('/api/admin/mcp/servers/:name', {
    preHandler: [fastify.authenticate],
    handler: async (request, reply) => {
      const { name } = request.params;
      const existing = mcpRouter.get(name);
      if (!existing) return reply.code(404).send({ error: 'Server not found' });

      const updated = await mcpRouter.register({ ...existing, ...request.body, name });

      // If URL changed, re-discover
      if (request.body.url && request.body.url !== existing.url) {
        mcpRouter.discover(name).catch((err) =>
          fastify.log.error(`MCP re-discover failed for ${name}: ${err.message}`)
        );
      }

      return updated;
    },
  });

  // POST /api/admin/mcp/servers/:name/discover - re-discover tools
  fastify.post('/api/admin/mcp/servers/:name/discover', {
    preHandler: [fastify.authenticate],
    handler: async (request, reply) => {
      const result = await mcpRouter.discover(request.params.name);
      if (result.status === 'not_found') {
        return reply.code(404).send({ error: 'Server not found' });
      }
      return result;
    },
  });

  // POST /api/admin/mcp/servers/:name/probe - health check
  fastify.post('/api/admin/mcp/servers/:name/probe', {
    preHandler: [fastify.authenticate],
    handler: async (request, reply) => {
      const result = await mcpRouter.probe(request.params.name);
      if (result.status === 'not_found') {
        return reply.code(404).send({ error: 'Server not found' });
      }
      return result;
    },
  });

  // DELETE /api/admin/mcp/servers/:name
  fastify.delete('/api/admin/mcp/servers/:name', {
    preHandler: [fastify.authenticate],
    handler: async (request, reply) => {
      const removed = await mcpRouter.unregister(request.params.name);
      if (!removed) return reply.code(404).send({ error: 'Server not found' });
      return reply.code(204).send();
    },
  });

  // ===== MCP Proxy (Streamable HTTP JSON-RPC) =====

  // POST /api/mcp/call - call a tool via MCP JSON-RPC
  fastify.post('/api/mcp/call', {
    preHandler: [fastify.authenticate],
    schema: {
      body: {
        type: 'object',
        required: ['tool'],
        properties: {
          tool: { type: 'string' },
          arguments: { type: 'object' },
          server: { type: 'string' },
        },
      },
    },
    handler: async (request, reply) => {
      const { tool, arguments: args = {}, server: serverName } = request.body;
      const userRoles = request.user.roles;

      let target;
      if (serverName) {
        const server = mcpRouter.get(serverName);
        if (!server) return reply.code(404).send({ error: `Server "${serverName}" not found` });
        target = { server, toolName: tool };
      } else {
        target = mcpRouter.route(tool);
      }

      if (!target) {
        return reply.code(404).send({ error: `No MCP server registered for tool "${tool}"` });
      }

      if (!mcpRouter.hasAccess(target.server, userRoles)) {
        return reply.code(403).send({
          error: `Access denied: tool "${tool}" on server "${target.server.name}"`,
          required_roles: target.server.roles,
          your_roles: userRoles,
        });
      }

      try {
        const result = await callTool(target.server.url, tool, args, target.server.headers);
        return reply.send({ jsonrpc: '2.0', result });
      } catch (err) {
        fastify.log.error(`MCP call error for tool "${tool}": ${err.message}`);
        return reply.code(502).send({
          error: `MCP server "${target.server.name}" call failed: ${err.message}`,
          tool,
        });
      }
    },
  });
}
