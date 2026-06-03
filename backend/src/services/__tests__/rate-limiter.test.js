import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import RateLimiterService from '../rate-limiter.js';
import { createMockFastify } from '../../../test/helpers/mock-fastify.js';

describe('RateLimiterService', () => {
  let svc;
  let fastify;
  let redis;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-15T10:30:00Z'));

    fastify = createMockFastify();
    redis = fastify.redis;
    svc = new RateLimiterService(fastify);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /**
   * Helper: set up redis.multi() to return a specific INCR result.
   * The mock multi() chain calls redis.incr/redis.expire under the hood,
   * but each chain creates its own vi.fn() wrappers, so we must mock
   * the full chain to control the exec() return value.
   */
  function mockMultiIncr(incrResult) {
    redis.multi.mockReturnValueOnce({
      incr: vi.fn().mockReturnThis(),
      expire: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue([incrResult, 1]),
    });
  }

  describe('checkApi', () => {
    it('returns allowed=true when no limits (0,0)', async () => {
      const result = await svc.checkApi('test_api', 'user1', {
        requests_per_minute: 0,
        requests_per_day: 0,
      });
      expect(result).toEqual({ allowed: true, remaining: -1, resetAt: 0, limitType: null });
    });

    it('returns allowed=true when limits object is empty', async () => {
      const result = await svc.checkApi('test_api', 'user1', {});
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(-1);
    });

    it('allows request under per-minute limit', async () => {
      mockMultiIncr(3);

      const result = await svc.checkApi('test_api', 'user1', {
        requests_per_minute: 10,
        requests_per_day: 0,
      });

      expect(result.allowed).toBe(true);
      expect(result.limitType).toBeNull();
    });

    it('blocks request when per-minute limit exceeded', async () => {
      mockMultiIncr(11);

      const result = await svc.checkApi('test_api', 'user1', {
        requests_per_minute: 10,
        requests_per_day: 0,
      });

      expect(result.allowed).toBe(false);
      expect(result.remaining).toBe(0);
      expect(result.limitType).toBe('requests_per_minute');
    });

    it('allows request under per-day limit', async () => {
      mockMultiIncr(50);

      const result = await svc.checkApi('test_api', 'user1', {
        requests_per_minute: 0,
        requests_per_day: 100,
      });

      expect(result.allowed).toBe(true);
      expect(result.limitType).toBeNull();
    });

    it('blocks request when per-day limit exceeded', async () => {
      mockMultiIncr(101);

      const result = await svc.checkApi('test_api', 'user1', {
        requests_per_minute: 0,
        requests_per_day: 100,
      });

      expect(result.allowed).toBe(false);
      expect(result.remaining).toBe(0);
      expect(result.limitType).toBe('requests_per_day');
    });

    it('checks per-minute before per-day', async () => {
      // per-minute will block (incr returns over-limit value)
      mockMultiIncr(11);

      const result = await svc.checkApi('test_api', 'user1', {
        requests_per_minute: 10,
        requests_per_day: 1000,
      });

      expect(result.allowed).toBe(false);
      expect(result.limitType).toBe('requests_per_minute');
      // multi should only be called once (per-minute), not twice
      expect(redis.multi).toHaveBeenCalledTimes(1);
    });

    it('returns correct remaining count via _checkWindow', async () => {
      mockMultiIncr(1);

      const result = await svc._checkWindow('rl:test:user1:min', 5, 60000);

      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(4); // 5 - 1
    });

    it('allows when both per-minute and per-day are under limits', async () => {
      // First call: per-minute check
      mockMultiIncr(2);
      // Second call: per-day check
      mockMultiIncr(50);

      const result = await svc.checkApi('test_api', 'user1', {
        requests_per_minute: 10,
        requests_per_day: 100,
      });

      expect(result.allowed).toBe(true);
    });
  });

  describe('checkLlm', () => {
    it('delegates to checkApi with apiName "llm"', async () => {
      const spy = vi.spyOn(svc, 'checkApi').mockResolvedValueOnce({
        allowed: true,
        remaining: -1,
        resetAt: 0,
        limitType: null,
      });

      const limits = { requests_per_minute: 5, requests_per_day: 100 };
      const result = await svc.checkLlm('user1', limits);

      expect(spy).toHaveBeenCalledWith('llm', 'user1', limits);
      expect(result.allowed).toBe(true);
    });
  });

  describe('_checkWindow', () => {
    it('uses Redis multi/incr/expire atomically', async () => {
      mockMultiIncr(1);

      await svc._checkWindow('rl:test:user1:min', 10, 60000);

      expect(redis.multi).toHaveBeenCalledTimes(1);
    });

    it('creates correct key with bucket = floor(now/windowMs)', async () => {
      const now = Date.now();
      const windowMs = 60000;
      const bucket = Math.floor(now / windowMs);
      const expectedKey = `rl:test:user1:min:${bucket}`;

      let capturedKey;
      redis.multi.mockReturnValueOnce({
        incr: vi.fn((key) => { capturedKey = key; return this; }),
        expire: vi.fn().mockReturnThis(),
        exec: vi.fn().mockResolvedValue([1, 1]),
      });

      await svc._checkWindow('rl:test:user1:min', 10, windowMs);

      expect(capturedKey).toBe(expectedKey);
    });

    it('sets expire to ceil(windowMs/1000) seconds', async () => {
      const windowMs = 60000;
      let capturedExpireArgs;
      redis.multi.mockReturnValueOnce({
        incr: vi.fn().mockReturnThis(),
        expire: vi.fn((...args) => { capturedExpireArgs = args; return this; }),
        exec: vi.fn().mockResolvedValue([1, 1]),
      });

      await svc._checkWindow('rl:test:user1:min', 10, windowMs);

      expect(capturedExpireArgs[1]).toBe(60);
    });

    it('fails open on Redis error', async () => {
      redis.multi.mockImplementationOnce(() => {
        throw new Error('Redis connection refused');
      });

      const result = await svc._checkWindow('rl:test:user1:min', 10, 60000);

      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(-1);
      expect(fastify.log.warn).toHaveBeenCalledWith(
        expect.stringContaining('Redis error'),
      );
    });

    it('fails open when multi().exec() rejects', async () => {
      redis.multi.mockReturnValueOnce({
        incr: vi.fn().mockReturnThis(),
        expire: vi.fn().mockReturnThis(),
        exec: vi.fn().mockRejectedValue(new Error('EXEC failed')),
      });

      const result = await svc._checkWindow('rl:test:user1:min', 10, 60000);

      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(-1);
    });

    it('computes correct resetAt as (bucket+1)*windowMs', async () => {
      const windowMs = 60000;
      const bucket = Math.floor(Date.now() / windowMs);
      const expectedResetAt = (bucket + 1) * windowMs;

      mockMultiIncr(1);

      const result = await svc._checkWindow('rl:test:user1:min', 10, windowMs);

      expect(result.resetAt).toBe(expectedResetAt);
    });
  });
});
