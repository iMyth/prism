import fp from 'fastify-plugin';
import ApiKeysService from '../services/api-keys.js';

export default fp(async (fastify) => {
  const apiKeys = new ApiKeysService(fastify);

  fastify.decorate('apiKeys', apiKeys);

  fastify.addHook('onReady', async () => {
    await apiKeys.init();
  });
});
