import fp from 'fastify-plugin';

export default fp(async (fastify, opts) => {
  /**
   * authenticate — validates x-api-key or Authorization header against Redis.
   * Attaches request.user with scopes if available.
   */
  fastify.decorate('authenticate', async (request, reply) => {
    const apiKey = request.headers['x-api-key'] ?? request.headers['authorization'];
    if (!apiKey) {
      return reply.code(401).send({ error: 'Missing authentication' });
    }

    const token = apiKey.replace('Bearer ', '');
    const key = await fastify.redis.get(`api_key:${token}`);
    if (!key) {
      return reply.code(403).send({ error: 'Invalid API key' });
    }

    const user = JSON.parse(key);

    // Check if key is revoked (for scoped keys stored in MongoDB)
    if (user.id?.startsWith('key:')) {
      const { ObjectId } = await import('mongodb');
      const docId = user.id.replace('key:', '');
      const doc = await fastify.mongo.collection('api_keys').findOne(
        { _id: new ObjectId(docId) },
        { projection: { revoked: 1 } },
      );
      if (!doc || doc.revoked) {
        await fastify.redis.del(`api_key:${token}`);
        return reply.code(403).send({ error: 'API key has been revoked' });
      }

      // Update last_used_at (fire-and-forget)
      fastify.mongo.collection('api_keys').updateOne(
        { _id: new ObjectId(docId) },
        { $set: { last_used_at: new Date() } },
      ).catch(() => {});
    }

    // Ensure scopes exist (backward compat with old session keys)
    if (!user.scopes) {
      user.scopes = { apis: ['*'], llm_proxy: true, admin: true };
    }
    if (!user.type) {
      user.type = 'session';
    }

    request.user = user;
  });

  /**
   * requireAdmin — checks if user has admin scope.
   * Must be used after authenticate in preHandler chain.
   */
  fastify.decorate('requireAdmin', async (request, reply) => {
    const user = request.user;
    if (!user) {
      return reply.code(401).send({ error: 'Not authenticated' });
    }

    const isAdmin = user.scopes?.admin === true || user.roles?.includes('admin');
    if (!isAdmin) {
      return reply.code(403).send({ error: 'Admin access required' });
    }
  });
});
