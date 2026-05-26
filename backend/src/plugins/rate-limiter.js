import fp from 'fastify-plugin';
import RateLimiterService from '../services/rate-limiter.js';

export default fp(async (fastify) => {
  const rateLimiter = new RateLimiterService(fastify);

  fastify.decorate('rateLimiter', rateLimiter);
});
