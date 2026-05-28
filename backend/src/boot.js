import 'dotenv/config';
import { initObservability } from './observability/langfuse.js';
import Fastify from 'fastify';
import app from './app.js';

// Initialize OpenTelemetry + Langfuse before any AI SDK calls
initObservability();

const port = parseInt(process.env.PORT || '3000', 10);
const host = process.env.HOST || '127.0.0.1';
const logLevel = process.env.LOG_LEVEL || 'info';

const fastify = Fastify({ logger: { level: logLevel } });

await fastify.register(app);

try {
  await fastify.listen({ port, host });
} catch (err) {
  fastify.log.error(err);
  process.exit(1);
}
