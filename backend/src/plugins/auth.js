import fp from 'fastify-plugin';

export default fp(async (fastify, opts) => {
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
    request.user = user;
  });
});
