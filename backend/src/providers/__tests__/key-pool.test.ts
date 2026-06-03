import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { KeyPool, createKeyPoolFromEnv } from '../key-pool.js';

describe('KeyPool', () => {
  describe('constructor', () => {
    it('creates pool from array of keys', () => {
      const pool = new KeyPool(['key1', 'key2']);
      expect(pool.acquire()).toBeTruthy();
    });

    it('trims whitespace from keys', () => {
      const pool = new KeyPool(['  key1  ', ' key2 ']);
      const k1 = pool.acquire();
      const k2 = pool.acquire();
      expect([k1, k2]).toContain('key1');
      expect([k1, k2]).toContain('key2');
    });

    it('throws if empty array provided', () => {
      expect(() => new KeyPool([])).toThrow('KeyPool requires at least one API key');
    });
  });

  describe('acquire', () => {
    it('returns keys in round-robin order', () => {
      const pool = new KeyPool(['a', 'b', 'c']);
      expect(pool.acquire()).toBe('a');
      expect(pool.acquire()).toBe('b');
      expect(pool.acquire()).toBe('c');
    });

    it('cycles back to first key after reaching end', () => {
      const pool = new KeyPool(['a', 'b']);
      expect(pool.acquire()).toBe('a');
      expect(pool.acquire()).toBe('b');
      expect(pool.acquire()).toBe('a');
    });

    it('skips dead keys during round-robin', () => {
      const pool = new KeyPool(['a', 'b', 'c'], 30_000);
      pool.acquire(); // a
      pool.acquire(); // b
      pool.reportError('b'); // mark b as dead
      pool.acquire(); // c
      const next = pool.acquire(); // should skip b, get a
      expect(next).toBe('a');
    });

    it('returns null when ALL keys are dead', () => {
      const pool = new KeyPool(['a', 'b'], 30_000);
      pool.reportError('a');
      pool.reportError('b');
      expect(pool.acquire()).toBeNull();
    });

    it('revives dead keys after recovery period elapses', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

      const pool = new KeyPool(['a', 'b'], 10_000); // 10s recovery
      pool.reportError('a');
      pool.reportError('b');
      expect(pool.acquire()).toBeNull();

      // Advance past recovery
      vi.setSystemTime(new Date('2024-01-01T00:00:11Z'));
      const key = pool.acquire();
      expect(key).not.toBeNull();

      vi.useRealTimers();
    });

    it('resets failure count on revived key', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

      const pool = new KeyPool(['a'], 5_000);
      pool.reportError('a');
      pool.reportError('a'); // failures = 2

      vi.setSystemTime(new Date('2024-01-01T00:00:06Z'));
      pool.acquire(); // should revive

      const stats = pool.getStats();
      expect(stats.active).toBe(1);
      expect(stats.dead).toBe(0);

      vi.useRealTimers();
    });
  });

  describe('reportError', () => {
    it('marks key as dead', () => {
      const pool = new KeyPool(['a', 'b'], 30_000);
      pool.reportError('a');
      const stats = pool.getStats();
      expect(stats.dead).toBe(1);
    });

    it('sets deadUntil to now + recoveryMs', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

      const pool = new KeyPool(['a'], 10_000);
      pool.reportError('a');

      // Key should be dead now
      expect(pool.acquire()).toBeNull();

      // But alive after recovery
      vi.setSystemTime(new Date('2024-01-01T00:00:11Z'));
      expect(pool.acquire()).toBe('a');

      vi.useRealTimers();
    });

    it('increments failure count', () => {
      const pool = new KeyPool(['a'], 30_000);
      pool.reportError('a');
      pool.reportError('a');
      // Internal state — check via stats
      const stats = pool.getStats();
      expect(stats.dead).toBe(1);
    });

    it('silently ignores unknown keys', () => {
      const pool = new KeyPool(['a']);
      expect(() => pool.reportError('unknown')).not.toThrow();
    });
  });

  describe('reportSuccess', () => {
    it('resets failure count to 0', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

      const pool = new KeyPool(['a', 'b'], 30_000);
      pool.reportError('a');
      pool.reportSuccess('a');
      // After recovery period, the key should be active with 0 failures
      vi.setSystemTime(new Date('2024-01-01T00:00:31Z'));
      const stats = pool.getStats();
      expect(stats.active).toBe(2);

      vi.useRealTimers();
    });

    it('silently ignores unknown keys', () => {
      const pool = new KeyPool(['a']);
      expect(() => pool.reportSuccess('unknown')).not.toThrow();
    });
  });

  describe('getStats', () => {
    it('returns correct total/active/dead counts', () => {
      const pool = new KeyPool(['a', 'b', 'c']);
      expect(pool.getStats()).toEqual({ total: 3, active: 3, dead: 0 });
      pool.reportError('a');
      expect(pool.getStats()).toEqual({ total: 3, active: 2, dead: 1 });
    });

    it('counts revived keys as active', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));

      const pool = new KeyPool(['a', 'b'], 5_000);
      pool.reportError('a');
      expect(pool.getStats().dead).toBe(1);

      vi.setSystemTime(new Date('2024-01-01T00:00:06Z'));
      expect(pool.getStats().dead).toBe(0);
      expect(pool.getStats().active).toBe(2);

      vi.useRealTimers();
    });
  });
});

describe('createKeyPoolFromEnv', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('reads comma-separated keys from MODEL_API_KEYS', () => {
    vi.stubEnv('MODEL_API_KEYS', 'key1,key2,key3');
    const pool = createKeyPoolFromEnv();
    const stats = pool.getStats();
    expect(stats.total).toBe(3);
  });

  it('falls back to single MODEL_API_KEY', () => {
    vi.stubEnv('MODEL_API_KEYS', '');
    vi.stubEnv('MODEL_API_KEY', 'single-key');
    const pool = createKeyPoolFromEnv();
    expect(pool.acquire()).toBe('single-key');
  });

  it('throws if neither env var is set', () => {
    vi.stubEnv('MODEL_API_KEYS', '');
    vi.stubEnv('MODEL_API_KEY', '');
    expect(() => createKeyPoolFromEnv()).toThrow('No API keys configured');
  });
});
