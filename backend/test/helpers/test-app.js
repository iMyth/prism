/**
 * Build a minimal Fastify app for integration testing with fastify.inject().
 */
import Fastify from 'fastify';
import { createMockMongo } from './mock-mongo.js';
import { createMockRedis } from './mock-redis.js';

export async function buildTestApp(routePlugin, opts = {}) {
  const app = Fastify({ logger: false });
  const { db } = createMockMongo();
  const redis = createMockRedis();

  app.decorate('mongo', db);
  app.decorate('redis', redis);

  app.decorate('authenticate', async (req, reply) => {
    if (opts.rejectAuth) {
      return reply.code(401).send({ error: 'Unauthorized' });
    }
    req.user = opts.user || { id: 'test-user', roles: ['admin'], scopes: { apis: ['*'], llm_proxy: true, admin: true } };
  });

  app.decorate('requireAdmin', async (req, reply) => {
    if (!req.user?.roles?.includes('admin')) {
      return reply.code(403).send({ error: 'Admin only' });
    }
  });

  // Add any additional decorated services from opts
  if (opts.decorate) {
    for (const [key, value] of Object.entries(opts.decorate)) {
      app.decorate(key, value);
    }
  }

  await app.register(routePlugin);
  return app;
}
