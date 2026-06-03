import { describe, it, expect, vi, beforeEach } from 'vitest';
import CircuitBreakerManager from '../circuit-breaker-manager.js';
import { createMockFastify } from '../../../test/helpers/mock-fastify.js';

describe('CircuitBreakerManager', () => {
  let svc;
  let fastify;

  beforeEach(() => {
    fastify = createMockFastify();
    svc = new CircuitBreakerManager(fastify);
  });

  describe('fire', () => {
    it('creates a breaker lazily on first call', async () => {
      expect(svc.breakers.size).toBe(0);

      await svc.fire('test_api', {}, async () => 'result');

      expect(svc.breakers.size).toBe(1);
      expect(svc.breakers.has('test_api')).toBe(true);
    });

    it('reuses breaker on subsequent calls', async () => {
      await svc.fire('test_api', {}, async () => 'first');
      const breaker1 = svc.breakers.get('test_api');

      await svc.fire('test_api', {}, async () => 'second');
      const breaker2 = svc.breakers.get('test_api');

      expect(breaker1).toBe(breaker2);
    });

    it('executes the provided function', async () => {
      const fn = vi.fn().mockResolvedValue('executed');

      const result = await svc.fire('test_api', {}, fn);

      expect(fn).toHaveBeenCalledTimes(1);
      expect(result).toBe('executed');
    });

    it('propagates return value from the function', async () => {
      const result = await svc.fire('test_api', {}, async () => ({
        status: 200,
        body: { data: 'hello' },
      }));

      expect(result).toEqual({ status: 200, body: { data: 'hello' } });
    });

    it('propagates errors from the function', async () => {
      const fn = async () => {
        throw new Error('upstream failure');
      };

      await expect(svc.fire('test_api', {}, fn)).rejects.toThrow('upstream failure');
    });

    it('creates separate breakers for different API names', async () => {
      await svc.fire('api_a', {}, async () => 'a');
      await svc.fire('api_b', {}, async () => 'b');

      expect(svc.breakers.size).toBe(2);
      expect(svc.breakers.has('api_a')).toBe(true);
      expect(svc.breakers.has('api_b')).toBe(true);
    });

    it('passes config options to breaker', async () => {
      const config = {
        timeout: 5000,
        failure_threshold: 30,
        recovery_timeout: 60000,
      };

      await svc.fire('configured_api', config, async () => 'ok');

      const breaker = svc.breakers.get('configured_api');
      expect(breaker).toBeDefined();
    });
  });

  describe('getStatus', () => {
    it('returns empty object when no breakers exist', () => {
      const status = svc.getStatus();
      expect(status).toEqual({});
    });

    it('returns status for all breakers', async () => {
      await svc.fire('api_a', {}, async () => 'a');
      await svc.fire('api_b', {}, async () => 'b');

      const status = svc.getStatus();

      expect(Object.keys(status)).toContain('api_a');
      expect(Object.keys(status)).toContain('api_b');

      for (const key of ['api_a', 'api_b']) {
        expect(status[key]).toHaveProperty('state');
        expect(status[key]).toHaveProperty('opened');
        expect(status[key]).toHaveProperty('closed');
        expect(status[key]).toHaveProperty('halfOpen');
      }
    });
  });

  describe('remove', () => {
    it('shuts down and removes the breaker', async () => {
      await svc.fire('to_remove', {}, async () => 'ok');
      expect(svc.breakers.has('to_remove')).toBe(true);

      const breaker = svc.breakers.get('to_remove');
      const shutdownSpy = vi.spyOn(breaker, 'shutdown');

      svc.remove('to_remove');

      expect(shutdownSpy).toHaveBeenCalledTimes(1);
      expect(svc.breakers.has('to_remove')).toBe(false);
    });

    it('does nothing for nonexistent breaker', () => {
      expect(() => svc.remove('nonexistent')).not.toThrow();
      expect(svc.breakers.size).toBe(0);
    });
  });
});
