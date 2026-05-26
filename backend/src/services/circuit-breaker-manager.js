/**
 * CircuitBreakerManager — per-API circuit breaker using opossum.
 * Lazily creates breakers on first use, keyed by API name.
 * Protects upstream systems from cascading failures.
 */

import CircuitBreaker from 'opossum';

export default class CircuitBreakerManager {
  constructor(fastify) {
    this.fastify = fastify;
    this.log = fastify.log;
    /** @type {Map<string, CircuitBreaker>} */
    this.breakers = new Map();
  }

  /**
   * Execute a function through a per-API circuit breaker.
   * Lazily creates the breaker if it doesn't exist.
   *
   * @param {string} apiName   - registered API name (breaker key)
   * @param {object} config    - { failure_threshold, recovery_timeout, timeout }
   * @param {Function} fn      - async function to execute (the HTTP call)
   * @returns {Promise<*>}     - result of fn()
   */
  async fire(apiName, config = {}, fn) {
    let breaker = this.breakers.get(apiName);

    if (!breaker) {
      breaker = this._createBreaker(apiName, config);
      this.breakers.set(apiName, breaker);
    }

    return breaker.fire(fn);
  }

  /**
   * Create a new circuit breaker for an API.
   */
  _createBreaker(apiName, config) {
    const breaker = new CircuitBreaker(
      // The function passed to CircuitBreaker receives the args from .fire()
      // We wrap: caller passes a function, breaker calls it
      async (fn) => fn(),
      {
        timeout: config.timeout || 30000,
        errorThresholdPercentage: config.failure_threshold || 50,
        resetTimeout: config.recovery_timeout || 30000,
        // Only count HTTP 5xx and network errors as failures
        errorFilter: (err) => {
          // Network errors and timeouts are always failures
          if (err.name === 'TimeoutError' || err.code === 'ABORT_ERR') return true;
          // HTTP 5xx are failures
          if (err.statusCode >= 500) return true;
          // 4xx are client errors, not upstream failures
          return false;
        },
      },
    );

    breaker.on('open', () => {
      this.log.warn(`[CircuitBreaker] ${apiName}: OPEN — upstream protected`);
    });

    breaker.on('halfOpen', () => {
      this.log.info(`[CircuitBreaker] ${apiName}: HALF-OPEN — testing recovery`);
    });

    breaker.on('close', () => {
      this.log.info(`[CircuitBreaker] ${apiName}: CLOSED — healthy`);
    });

    return breaker;
  }

  /**
   * Get status of all breakers (for admin UI).
   */
  getStatus() {
    const status = {};
    for (const [name, breaker] of this.breakers) {
      status[name] = {
        state: breaker.status.stats,
        opened: breaker.opened,
        closed: breaker.closed,
        halfOpen: breaker.halfOpen,
      };
    }
    return status;
  }

  /**
   * Remove a breaker (when API is deleted).
   */
  remove(apiName) {
    const breaker = this.breakers.get(apiName);
    if (breaker) {
      breaker.shutdown();
      this.breakers.delete(apiName);
    }
  }
}
