import Fastify from 'fastify';
import app from './app.js';

const fastify = Fastify({ logger: { level: 'info' } });

await fastify.register(app);

try {
  await fastify.listen({ port: 3000, host: '127.0.0.1' });
} catch (err) {
  fastify.log.error(err);
  process.exit(1);
}
