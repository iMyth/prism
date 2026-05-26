import fp from 'fastify-plugin';
import CircuitBreakerManager from '../services/circuit-breaker-manager.js';

export default fp(async (fastify) => {
  const circuitBreaker = new CircuitBreakerManager(fastify);

  fastify.decorate('circuitBreaker', circuitBreaker);
});
