import McpRouterService from '../services/mcp-router.js';

export default async function mcpRoutes(fastify) {
  const mcpRouter = new McpRouterService(fastify);

  // Load registry on startup
  await mcpRouter.load();

  // Expose on fastify instance for other routes
  fastify.decorate('mcpRouter', mcpRouter);

  // ===== Discovery =====

  // GET /api/mcp/servers - list all registered MCP servers
  fastify.get('/api/mcp/servers', {
    preHandler: [fastify.authenticate],
    handler: async (request) => {
      return mcpRouter.listAll();
    },
  });

  // GET /api/mcp/tools - discover available tools (filtered by user roles)
  fastify.get('/api/mcp/tools', {
    preHandler: [fastify.authenticate],
    handler: async (request) => {
      return mcpRouter.discover(request.user.roles);
    },
  });

  // GET /api/mcp/servers/:name - get specific server details
  fastify.get('/api/mcp/servers/:name', {
    preHandler: [fastify.authenticate],
    handler: async (request, reply) => {
      const server = mcpRouter.get(request.params.name);
      if (!server) return reply.code(404).send({ error: 'Server not found' });
      return server;
    },
  });

  // GET /api/mcp/servers/:name/readme - get server readme content
  fastify.get('/api/mcp/servers/:name/readme', {
    preHandler: [fastify.authenticate],
    handler: async (request, reply) => {
      const server = mcpRouter.get(request.params.name);
      if (!server) return reply.code(404).send({ error: 'Server not found' });
      return { name: server.name, readme: server.readme || '' };
    },
  });

  // ===== Admin =====

  // POST /api/admin/mcp/servers - register new MCP server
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
          tools: {
            type: 'array',
            items: {
              type: 'object',
              required: ['name'],
              properties: {
                name: { type: 'string' },
                description: { type: 'string' },
                input_schema: { type: 'object' },
              },
            },
          },
          roles: { type: 'array', items: { type: 'string' } },
          headers: { type: 'object' },
        },
      },
    },
    handler: async (request, reply) => {
      const config = { ...request.body, status: 'unknown' };
      await mcpRouter.register(config);

      // Probe connectivity in background
      mcpRouter.probe(config.name).catch((err) =>
        fastify.log.error(`MCP probe failed for ${config.name}: ${err.message}`)
      );

      return reply.code(201).send({ message: 'MCP server registered', name: config.name });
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

  // POST /api/admin/mcp/sync - sync MCP servers from GitLab group
  fastify.post('/api/admin/mcp/sync', {
    preHandler: [fastify.authenticate],
    handler: async (request, reply) => {
      try {
        const groupPath = process.env.GITLAB_MCP_GROUP || 'ai-platform/mcp';
        const token = process.env.GITLAB_TOKEN;

        if (!token) {
          return reply.code(400).send({ error: 'GITLAB_TOKEN not configured' });
        }

        const result = await mcpRouter.syncFromGitLabGroup(groupPath, token);
        return result;
      } catch (err) {
        fastify.log.error(`[mcp-sync] Error: ${err.message}`);
        return reply.code(500).send({ error: err.message });
      }
    },
  });

  // ===== MCP Proxy (ESB-style transparent forward) =====

  // POST /api/mcp/call - call a tool on the appropriate MCP server
  fastify.post('/api/mcp/call', {
    preHandler: [fastify.authenticate],
    schema: {
      body: {
        type: 'object',
        required: ['tool'],
        properties: {
          tool: { type: 'string' },
          arguments: { type: 'object' },
          server: { type: 'string' }, // optional: directly specify server
        },
      },
    },
    handler: async (request, reply) => {
      const { tool, arguments: args = {}, server: serverName } = request.body;
      const userRoles = request.user.roles;

      // Route: find which server handles this tool
      let target;
      if (serverName) {
        const server = mcpRouter.get(serverName);
        if (!server) return reply.code(404).send({ error: `Server "${serverName}" not found` });
        target = { server, url: `${server.url}/tools/${tool}` };
      } else {
        target = mcpRouter.route(tool);
      }

      if (!target) {
        return reply.code(404).send({ error: `No MCP server registered for tool "${tool}"` });
      }

      // Authz: check user role access
      if (!mcpRouter.hasAccess(target.server, userRoles)) {
        return reply.code(403).send({
          error: `Access denied: tool "${tool}" on server "${target.server.name}"`,
          required_roles: target.server.roles,
          your_roles: userRoles,
        });
      }

      // Transparent proxy: forward to MCP server
      try {
        const upstreamRes = await fetch(target.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...target.server.headers,
          },
          body: JSON.stringify({ tool, arguments: args }),
          signal: AbortSignal.timeout(30000),
        });

        const data = await upstreamRes.json();
        return reply.code(upstreamRes.status).send(data);
      } catch (err) {
        fastify.log.error(`MCP proxy error for tool "${tool}": ${err.message}`);
        return reply.code(502).send({
          error: `MCP server "${target.server.name}" unavailable`,
          tool,
        });
      }
    },
  });
}
