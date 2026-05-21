import TokenStatsService from '../services/token-stats.js';

export default async function statsRoutes(fastify) {
  const tokenStats = new TokenStatsService(fastify);

  // GET /api/stats/tokens — current user's token usage summary
  fastify.get('/api/stats/tokens', {
    preHandler: [fastify.authenticate],
    handler: async (request) => {
      return tokenStats.getUserStats(request.user.id);
    },
  });

  // GET /api/stats/tokens/:userId — admin view of specific user
  fastify.get('/api/stats/tokens/:userId', {
    preHandler: [fastify.authenticate],
    handler: async (request) => {
      return tokenStats.getUserStats(request.params.userId);
    },
  });
}
