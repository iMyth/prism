import { describe, it, expect, vi, beforeEach } from 'vitest';
import TokenStatsService from '../token-stats.js';
import { createMockFastify } from '../../../test/helpers/mock-fastify.js';

describe('TokenStatsService', () => {
  let svc;
  let fastify;
  let redis;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-15T12:00:00Z'));

    fastify = createMockFastify();
    redis = fastify.redis;
    svc = new TokenStatsService(fastify);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('record', () => {
    it('creates correct Redis key with date', async () => {
      await svc.record('user1', 'gpt-4', 100, 50);

      expect(redis.multi).toHaveBeenCalledTimes(1);
      // The key should be token:stats:user1:daily:2026-01-15
      // hIncrBy is called on the multi chain; we verify through the underlying mock
      expect(redis.hIncrBy).toHaveBeenCalledWith(
        'token:stats:user1:daily:2026-01-15',
        'gpt-4:prompt',
        100,
      );
    });

    it('calls hIncrBy for prompt, completion, and total', async () => {
      await svc.record('user1', 'gpt-4', 100, 50);

      expect(redis.hIncrBy).toHaveBeenCalledWith(
        'token:stats:user1:daily:2026-01-15',
        'gpt-4:prompt',
        100,
      );
      expect(redis.hIncrBy).toHaveBeenCalledWith(
        'token:stats:user1:daily:2026-01-15',
        'gpt-4:completion',
        50,
      );
      expect(redis.hIncrBy).toHaveBeenCalledWith(
        'token:stats:user1:daily:2026-01-15',
        'gpt-4:total',
        150,
      );
    });

    it('sets 90-day TTL via expire', async () => {
      await svc.record('user1', 'gpt-4', 100, 50);

      expect(redis.expire).toHaveBeenCalledWith(
        'token:stats:user1:daily:2026-01-15',
        86400 * 90,
      );
    });

    it('handles zero tokens', async () => {
      await svc.record('user1', 'gpt-4', 0, 0);

      expect(redis.hIncrBy).toHaveBeenCalledWith(
        'token:stats:user1:daily:2026-01-15',
        'gpt-4:prompt',
        0,
      );
      expect(redis.hIncrBy).toHaveBeenCalledWith(
        'token:stats:user1:daily:2026-01-15',
        'gpt-4:completion',
        0,
      );
      expect(redis.hIncrBy).toHaveBeenCalledWith(
        'token:stats:user1:daily:2026-01-15',
        'gpt-4:total',
        0,
      );
    });
  });

  describe('getUserStats', () => {
    it('scans correct pattern for userId', async () => {
      redis.scan.mockResolvedValue({ cursor: 0, keys: [] });

      await svc.getUserStats('user1');

      expect(redis.scan).toHaveBeenCalledWith(0, {
        MATCH: 'token:stats:user1:daily:*',
        COUNT: 100,
      });
    });

    it('aggregates stats across multiple days', async () => {
      redis.scan.mockResolvedValue({
        cursor: 0,
        keys: [
          'token:stats:user1:daily:2026-01-14',
          'token:stats:user1:daily:2026-01-15',
        ],
      });

      redis.hGetAll
        .mockResolvedValueOnce({
          'gpt-4:prompt': '100',
          'gpt-4:completion': '50',
          'gpt-4:total': '150',
        })
        .mockResolvedValueOnce({
          'gpt-4:prompt': '200',
          'gpt-4:completion': '80',
          'gpt-4:total': '280',
        });

      const result = await svc.getUserStats('user1');

      expect(result.prompt).toBe(300);
      expect(result.completion).toBe(130);
      expect(result.total).toBe(430);
      expect(result.daily).toHaveLength(2);
    });
  });

  describe('getAllUserStats', () => {
    it('groups stats by userId', async () => {
      redis.scan.mockResolvedValue({
        cursor: 0,
        keys: [
          'token:stats:user1:daily:2026-01-15',
          'token:stats:user2:daily:2026-01-15',
        ],
      });

      redis.hGetAll
        .mockResolvedValueOnce({
          'gpt-4:prompt': '100',
          'gpt-4:completion': '50',
          'gpt-4:total': '150',
        })
        .mockResolvedValueOnce({
          'gpt-4:prompt': '200',
          'gpt-4:completion': '100',
          'gpt-4:total': '300',
        });

      const result = await svc.getAllUserStats();

      expect(result.users).toHaveLength(2);
      expect(result.total_users).toBe(2);
    });

    it('sorts users by total descending', async () => {
      redis.scan.mockResolvedValue({
        cursor: 0,
        keys: [
          'token:stats:lowuser:daily:2026-01-15',
          'token:stats:highuser:daily:2026-01-15',
        ],
      });

      redis.hGetAll
        .mockResolvedValueOnce({
          'gpt-4:prompt': '10',
          'gpt-4:completion': '5',
          'gpt-4:total': '15',
        })
        .mockResolvedValueOnce({
          'gpt-4:prompt': '500',
          'gpt-4:completion': '200',
          'gpt-4:total': '700',
        });

      const result = await svc.getAllUserStats();

      expect(result.users[0].userId).toBe('highuser');
      expect(result.users[1].userId).toBe('lowuser');
    });

    it('computes global totals', async () => {
      redis.scan.mockResolvedValue({
        cursor: 0,
        keys: [
          'token:stats:user1:daily:2026-01-15',
          'token:stats:user2:daily:2026-01-15',
        ],
      });

      redis.hGetAll
        .mockResolvedValueOnce({
          'gpt-4:prompt': '100',
          'gpt-4:completion': '50',
          'gpt-4:total': '150',
        })
        .mockResolvedValueOnce({
          'gpt-4:prompt': '200',
          'gpt-4:completion': '100',
          'gpt-4:total': '300',
        });

      const result = await svc.getAllUserStats();

      expect(result.global_prompt).toBe(300);
      expect(result.global_completion).toBe(150);
      expect(result.global_total).toBe(450);
    });

    it('handles userIds with colons', async () => {
      redis.scan.mockResolvedValue({
        cursor: 0,
        keys: [
          'token:stats:org:user1:daily:2026-01-15',
        ],
      });

      redis.hGetAll.mockResolvedValueOnce({
        'gpt-4:prompt': '100',
        'gpt-4:completion': '50',
        'gpt-4:total': '150',
      });

      const result = await svc.getAllUserStats();

      expect(result.users).toHaveLength(1);
      expect(result.users[0].userId).toBe('org:user1');
    });

    it('uses wildcard pattern when dateRange is "all"', async () => {
      redis.scan.mockResolvedValue({ cursor: 0, keys: [] });

      await svc.getAllUserStats('all');

      expect(redis.scan).toHaveBeenCalledWith(0, {
        MATCH: 'token:stats:*:daily:*',
        COUNT: 100,
      });
    });

    it('uses specific date pattern when dateRange is provided', async () => {
      redis.scan.mockResolvedValue({ cursor: 0, keys: [] });

      await svc.getAllUserStats('2026-01-15');

      expect(redis.scan).toHaveBeenCalledWith(0, {
        MATCH: 'token:stats:*:daily:2026-01-15',
        COUNT: 100,
      });
    });
  });

  describe('scanKeys', () => {
    it('paginates through multiple scan calls', async () => {
      redis.scan
        .mockResolvedValueOnce({ cursor: 5, keys: ['key1', 'key2'] })
        .mockResolvedValueOnce({ cursor: 0, keys: ['key3'] });

      const keys = await svc.scanKeys('token:stats:*');

      expect(keys).toEqual(['key1', 'key2', 'key3']);
      expect(redis.scan).toHaveBeenCalledTimes(2);
    });
  });
});
