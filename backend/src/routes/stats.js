import TokenStatsService from '../services/token-stats.js';

export default async function statsRoutes(fastify) {
  const tokenStats = new TokenStatsService(fastify);

  // Create indexes for chat_history collection
  fastify.addHook('onReady', async () => {
    const col = fastify.mongo.collection('chat_history');
    await col.createIndex({ session_id: 1 }, { unique: true });
    await col.createIndex({ updated_at: -1 });
    await col.createIndex({ user: 1 });
    await col.createIndex({ title: 'text', 'messages.content': 'text' });
  });

  // GET /api/stats/tokens — current user's token usage summary
  fastify.get('/api/stats/tokens', {
    preHandler: [fastify.authenticate],
    handler: async (request) => {
      return tokenStats.getUserStats(request.user.id);
    },
  });

  // GET /api/stats/tokens/:userId — admin view of specific user
  fastify.get('/api/stats/tokens/:userId', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    handler: async (request) => {
      return tokenStats.getUserStats(request.params.userId);
    },
  });

  // GET /api/stats/tokens/all — admin view of all users, sorted by consumption
  fastify.get('/api/stats/tokens/all', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    handler: async (request) => {
      return tokenStats.getAllUserStats();
    },
  });

  // GET /api/stats/dlp — DLP audit statistics
  fastify.get('/api/stats/dlp', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    handler: async () => {
      const col = fastify.mongo.collection('dlp_audit');
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const [totalScanned, blockedToday, recentLogs, latencyAvg] = await Promise.all([
        // 今日扫描总数
        col.countDocuments({ timestamp: { $gte: today } }),
        // 今日拦截数
        col.countDocuments({ timestamp: { $gte: today }, upstream_status: 'blocked' }),
        // 最近 20 条审计记录
        col.find({})
          .sort({ timestamp: -1 })
          .limit(20)
          .project({ _id: 0, timestamp: 1, user: 1, model: 1, input_len: 1, upstream_status: 1 })
          .toArray(),
        // 平均扫描延迟（从日志时间戳估算，暂返回 0）
        Promise.resolve(0),
      ]);

      return {
        today: {
          scanned: totalScanned,
          blocked: blockedToday,
          avgLatencyMs: latencyAvg,
          falsePositiveRate: 0, // 需要人工标记后计算
        },
        logs: recentLogs,
      };
    },
  });

  // GET /api/chat-history — paginated session list
  fastify.get('/api/chat-history', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    handler: async (request) => {
      const col = fastify.mongo.collection('chat_history');
      const page = Math.max(1, parseInt(request.query.page) || 1);
      const pageSize = Math.min(50, Math.max(1, parseInt(request.query.pageSize) || 20));
      const user = request.query.user?.trim();
      const search = request.query.search?.trim();
      const startDate = request.query.startDate;
      const endDate = request.query.endDate;

      const query = {};
      if (user) query.user = { $regex: user, $options: 'i' };
      if (search) query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { 'messages.content': { $regex: search, $options: 'i' } },
      ];
      if (startDate || endDate) {
        query.updated_at = {};
        if (startDate) query.updated_at.$gte = new Date(startDate);
        if (endDate) query.updated_at.$lte = new Date(endDate);
      }

      const [total, sessions] = await Promise.all([
        col.countDocuments(query),
        col.find(query)
          .sort({ updated_at: -1 })
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .project({ _id: 0, session_id: 1, user: 1, model: 1, title: 1, message_count: 1, created_at: 1, updated_at: 1 })
          .toArray(),
      ]);

      return { total, page, pageSize, sessions };
    },
  });

  // GET /api/chat-history/:sessionId — full conversation detail
  fastify.get('/api/chat-history/:sessionId', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    handler: async (request, reply) => {
      const col = fastify.mongo.collection('chat_history');
      const session = await col.findOne(
        { session_id: request.params.sessionId },
        { projection: { _id: 0 } },
      );
      if (!session) {
        return reply.code(404).send({ error: 'Session not found' });
      }
      return session;
    },
  });
}
