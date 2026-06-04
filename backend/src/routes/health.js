/**
 * Health check endpoint for Docker/K8s probes.
 * GET /api/health — returns service status + dependency connectivity.
 */

export default async function healthRoutes(fastify) {
  fastify.get('/api/health', {
    handler: async (request, reply) => {
      const checks = {};

      // MongoDB
      try {
        await fastify.mongo.command({ ping: 1 });
        checks.mongodb = 'ok';
      } catch {
        checks.mongodb = 'down';
      }

      // Redis
      try {
        const pong = await fastify.redis.ping();
        checks.redis = pong === 'PONG' ? 'ok' : 'down';
      } catch {
        checks.redis = 'down';
      }

      const allHealthy = Object.values(checks).every((v) => v === 'ok');

      return reply.code(allHealthy ? 200 : 503).send({
        status: allHealthy ? 'healthy' : 'degraded',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
        checks,
      });
    },
  });
}
