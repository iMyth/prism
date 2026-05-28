import fp from 'fastify-plugin';
import { createClient } from 'redis';

export default fp(async (fastify, opts) => {
  const url = process.env.REDIS_URL || 'redis://localhost:6379';
  const redis = createClient({ url });

  redis.on('error', (err) => fastify.log.error('Redis error:', err));

  await redis.connect();

  fastify.decorate('redis', redis);
  fastify.addHook('onClose', async () => {
    await redis.quit();
  });
}, { name: 'redis' });
