import crypto from 'node:crypto';

export default async function authRoutes(fastify) {
  // POST /api/auth/login
  fastify.post('/api/auth/login', async (request, reply) => {
    const { username, password } = request.body ?? {};

    // Validate against env credentials
    const envUser = process.env.ADMIN_USERNAME || 'admin';
    const envPass = process.env.ADMIN_PASSWORD || 'admin';

    if (username !== envUser || password !== envPass) {
      return reply.code(401).send({ error: 'Invalid credentials' });
    }

    // Generate API key
    const apiKey = `sk_${crypto.randomBytes(24).toString('hex')}`;

    // Store in Redis with 24h TTL
    const user = {
      id: username,
      name: username,
      roles: ['admin'],
      type: 'session',
      scopes: { apis: ['*'], llm_proxy: true, admin: true },
    };
    await fastify.redis.set(`api_key:${apiKey}`, JSON.stringify(user), 'EX', 86400);

    return { apiKey, expires_in: 86400 };
  });
}
