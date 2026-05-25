/**
 * MCP Streamable HTTP endpoints.
 * Exposes registered legacy APIs as MCP tools for AI Agent consumption.
 * No external MCP server support — only registered APIs.
 */

export default async function mcpRoutes(fastify) {
  const registry = () => fastify.apiRegistry;
  const executor = () => fastify.apiExecutor;

  // GET /api/mcp/tools — list all registered API tools (MCP tools/list)
  fastify.get('/api/mcp/tools', {
    preHandler: [fastify.authenticate],
    handler: async (request) => {
      const userRoles = request.user.roles;
      return registry().getToolsForUser(userRoles);
    },
  });

  // POST /api/mcp/call — call a registered API via MCP protocol (MCP tools/call)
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
