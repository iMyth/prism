import crypto from 'node:crypto';

const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 300; // 5 minutes

export default async function authRoutes(fastify) {
  // POST /api/auth/login
  fastify.post('/api/auth/login', async (request, reply) => {
    const { username, password } = request.body ?? {};

    // Require explicit credentials — never fall back to defaults
    const envUser = process.env.ADMIN_USERNAME;
    const envPass = process.env.ADMIN_PASSWORD;

    if (!envUser || !envPass) {
      fastify.log.error('[Auth] ADMIN_USERNAME and ADMIN_PASSWORD must be set');
      return reply.code(500).send({ error: 'Authentication not configured' });
    }

    // Brute-force protection: rate limit per IP
    const clientIp = request.ip;
    const lockKey = `auth:lockout:${clientIp}`;
    const attemptKey = `auth:attempts:${clientIp}`;

    // Check if IP is locked out
    const locked = await fastify.redis.get(lockKey);
    if (locked) {
      const ttl = await fastify.redis.ttl(lockKey);
      return reply.code(429).send({
        error: `Too many failed attempts. Try again in ${ttl} seconds.`,
      });
    }

    if (username !== envUser || password !== envPass) {
      // Increment failed attempts
      const attempts = await fastify.redis.incr(attemptKey);
      if (attempts === 1) {
        await fastify.redis.expire(attemptKey, LOCKOUT_SECONDS);
      }

      // Lock out after MAX_LOGIN_ATTEMPTS
      if (attempts >= MAX_LOGIN_ATTEMPTS) {
        await fastify.redis.set(lockKey, '1', 'EX', LOCKOUT_SECONDS);
        await fastify.redis.del(attemptKey);
        fastify.log.warn(`[Auth] IP ${clientIp} locked out after ${attempts} failed attempts`);
      }

      return reply.code(401).send({ error: 'Invalid credentials' });
    }

    // Successful login — reset attempt counter
    await fastify.redis.del(attemptKey);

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
