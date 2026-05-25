/**
 * Fastify plugin for API Registry — creates the registry and executor
 * services, decorates them on fastify, and syncs APIs into the MCP
 * tool index on startup.
 */
import fp from 'fastify-plugin';
import ApiRegistryService from '../services/api-registry.js';
import ApiExecutorService from '../services/api-executor.js';

export default fp(async (fastify) => {
  const registry = new ApiRegistryService(fastify);
  const executor = new ApiExecutorService(fastify);

  fastify.decorate('apiRegistry', registry);
  fastify.decorate('apiExecutor', executor);

  // Load registered APIs from MongoDB into memory cache on startup.
  fastify.addHook('onReady', async () => {
    await registry.load();
    fastify.log.info('API Registry loaded');
  });
});
