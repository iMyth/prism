import 'dotenv/config';
import { initObservability } from './observability/langfuse.js';
import Fastify from 'fastify';
import app from './app.js';

// Initialize OpenTelemetry + Langfuse before any AI SDK calls
initObservability();

const port = parseInt(process.env.PORT || '3000', 10);
const host = process.env.HOST || '127.0.0.1';
const logLevel = process.env.LOG_LEVEL || 'info';

const fastify = Fastify({
  logger: { level: logLevel },
  bodyLimit: 1048576, // 1 MB
});

await fastify.register(app);

// Graceful shutdown
const signals = ['SIGINT', 'SIGTERM'];
let isShuttingDown = false;

for (const signal of signals) {
  process.on(signal, async () => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    fastify.log.info(`Received ${signal}, shutting down gracefully...`);

    try {
      await fastify.close();
      fastify.log.info('Server closed');
      process.exit(0);
    } catch (err) {
      fastify.log.error({ err }, 'Error during shutdown');
      process.exit(1);
    }
  });
}

try {
  await fastify.listen({ port, host });
} catch (err) {
  fastify.log.error(err);
  process.exit(1);
}
