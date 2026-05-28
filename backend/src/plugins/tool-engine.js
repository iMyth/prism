/**
 * Fastify plugin: registers ToolEngine as `fastify.toolEngine`.
 */
import fp from 'fastify-plugin';
import { ToolEngine } from '../services/tool-engine.js';

export default fp(
  async (fastify) => {
    const engine = new ToolEngine(fastify);

    // Defer init/load to onReady so all DB plugins are fully connected
    fastify.addHook('onReady', async () => {
      await engine.init();
      await engine.load();
    });

    fastify.decorate('toolEngine', engine);
  },
  { dependencies: ['mongo'] },
);
