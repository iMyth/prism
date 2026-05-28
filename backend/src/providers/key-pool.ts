/**
 * KeyPool — manages a pool of API keys with round-robin rotation,
 * failure tracking, and automatic recovery.
 *
 * Keys marked as dead are skipped during acquisition and probed
 * for recovery after a cooldown period.
 */

interface KeyEntry {
  key: string;
  status: 'active' | 'dead';
  deadUntil: number;
  failures: number;
}

export interface KeyPoolStats {
  total: number;
  active: number;
  dead: number;
}

export class KeyPool {
  private keys: KeyEntry[];
  private cursor = 0;
  private readonly recoveryMs: number;

  /**
   * @param apiKeys - array of API key strings
   * @param recoveryMs - how long a dead key stays excluded (default 30s)
   */
  constructor(apiKeys: string[], recoveryMs = 30_000) {
    if (apiKeys.length === 0) {
      throw new Error('KeyPool requires at least one API key');
    }
    this.keys = apiKeys.map((key) => ({
      key: key.trim(),
      status: 'active',
      deadUntil: 0,
      failures: 0,
    }));
    this.recoveryMs = recoveryMs;
  }

  /**
   * Acquire the next available key (round-robin).
   * Skips dead keys whose cooldown hasn't expired.
   * Returns null if ALL keys are dead.
   */
  acquire(): string | null {
    const now = Date.now();

    // First pass: revive any dead keys past their cooldown
    for (const entry of this.keys) {
      if (entry.status === 'dead' && now >= entry.deadUntil) {
        entry.status = 'active';
        entry.failures = 0;
      }
    }

    // Round-robin through active keys
    const total = this.keys.length;
    for (let i = 0; i < total; i++) {
      const entry = this.keys[(this.cursor + i) % total];
      if (entry.status === 'active') {
        this.cursor = (this.cursor + i + 1) % total;
        return entry.key;
      }
    }

    return null; // All keys dead
  }

  /**
   * Report that a key encountered a retriable error (429/401).
   * Marks it dead for the recovery period.
   */
  reportError(key: string): void {
    const entry = this.findEntry(key);
    if (!entry) return;

    entry.failures++;
    entry.status = 'dead';
    entry.deadUntil = Date.now() + this.recoveryMs;
  }

  /**
   * Report that a key succeeded — reset failure counter.
   */
  reportSuccess(key: string): void {
    const entry = this.findEntry(key);
    if (!entry) return;
    entry.failures = 0;
  }

  /** Get pool statistics. */
  getStats(): KeyPoolStats {
    const now = Date.now();
    const active = this.keys.filter(
      (e) => e.status === 'active' || now >= e.deadUntil,
    ).length;
    return {
      total: this.keys.length,
      active,
      dead: this.keys.length - active,
    };
  }

  private findEntry(key: string): KeyEntry | undefined {
    return this.keys.find((e) => e.key === key);
  }
}

/**
 * Create a KeyPool from the MODEL_API_KEYS env var (comma-separated).
 * Falls back to MODEL_API_KEY (single key) for backward compatibility.
 */
export function createKeyPoolFromEnv(): KeyPool {
  const multiKeys = process.env.MODEL_API_KEYS;
  if (multiKeys) {
    const keys = multiKeys.split(',').map((k) => k.trim()).filter(Boolean);
    if (keys.length > 0) return new KeyPool(keys);
  }

  const singleKey = process.env.MODEL_API_KEY;
  if (singleKey) return new KeyPool([singleKey]);

  throw new Error('No API keys configured: set MODEL_API_KEYS or MODEL_API_KEY');
}
