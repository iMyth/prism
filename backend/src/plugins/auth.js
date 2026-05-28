import fp from 'fastify-plugin';
import { ObjectId } from 'mongodb';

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

    let user;
    try {
      user = JSON.parse(key);
    } catch (err) {
      fastify.log.error(`[Auth] corrupted Redis key data: ${err.message}`);
      return reply.code(403).send({ error: 'Invalid API key data' });
    }

    // Check if key is revoked (for scoped keys stored in MongoDB)
    if (user.id?.startsWith('key:')) {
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
    // Default to minimal permissions — no admin, no LLM proxy, no API access
    if (!user.scopes) {
      user.scopes = { apis: [], llm_proxy: false, admin: false };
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
