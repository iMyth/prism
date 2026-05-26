/**
 * Admin routes for audit log querying.
 * GET /api/admin/audit — query audit logs with filters and pagination.
 */

export default async function auditRoutes(fastify) {
  fastify.get('/api/admin/audit', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    schema: {
      querystring: {
        type: 'object',
        properties: {
          user: { type: 'string' },
          action: { type: 'string', enum: ['api_call', 'llm_call', 'rate_limited', 'circuit_open'] },
          apiName: { type: 'string' },
          dateFrom: { type: 'string' },
          dateTo: { type: 'string' },
          page: { type: 'integer', minimum: 1, default: 1 },
          pageSize: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
        },
      },
    },
    handler: async (request) => {
      return fastify.auditLogger.query(request.query);
    },
  });
}
