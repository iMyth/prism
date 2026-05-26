/**
 * RateLimiterService — fixed-window rate limiting using Redis.
 * Supports per-API per-user limits (requests_per_minute, requests_per_day).
 * Also supports global LLM proxy rate limiting.
 */

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export default class RateLimiterService {
  constructor(fastify) {
    this.fastify = fastify;
    this.log = fastify.log;
  }

  /** Lazy access to Redis (plugin load order may vary) */
  get redis() {
    return this.fastify.redis;
  }

  /**
   * Check API rate limits for a user.
   * @param {string} apiName  - registered API name
   * @param {string} userId   - user ID or IP
   * @param {object} limits   - { requests_per_minute: number, requests_per_day: number }
   * @returns {Promise<{ allowed: boolean, remaining: number, resetAt: number, limitType: string|null }>}
   */
  async checkApi(apiName, userId, limits = {}) {
    const rpm = limits.requests_per_minute || 0;
    const rpd = limits.requests_per_day || 0;

    // 0 = unlimited
    if (!rpm && !rpd) {
      return { allowed: true, remaining: -1, resetAt: 0, limitType: null };
    }

    // Check per-minute first (stricter window)
    if (rpm > 0) {
      const minResult = await this._checkWindow(`rl:${apiName}:${userId}:min`, rpm, MINUTE_MS);
      if (!minResult.allowed) {
        return { ...minResult, limitType: 'requests_per_minute' };
      }
    }

    // Check per-day
    if (rpd > 0) {
      const dayResult = await this._checkWindow(`rl:${apiName}:${userId}:day`, rpd, DAY_MS);
      if (!dayResult.allowed) {
        return { ...dayResult, limitType: 'requests_per_day' };
      }
    }

    return { allowed: true, remaining: -1, resetAt: 0, limitType: null };
  }

  /**
   * Check LLM proxy rate limits.
   * @param {string} userId
   * @param {object} limits - { requests_per_minute: number, requests_per_day: number }
   */
  async checkLlm(userId, limits = {}) {
    return this.checkApi('llm', userId, limits);
  }

  /**
   * Fixed-window counter using Redis.
   * Key: {prefix}:{bucket}  where bucket = floor(now / windowMs)
   */
  async _checkWindow(prefix, limit, windowMs) {
    const now = Date.now();
    const bucket = Math.floor(now / windowMs);
    const key = `${prefix}:${bucket}`;
    const resetAt = (bucket + 1) * windowMs;

    try {
      // Atomic increment + set TTL
      const count = await this.redis.multi()
        .incr(key)
        .expire(key, Math.ceil(windowMs / 1000))
        .exec();

      const current = count[0]; // INCR result

      if (current > limit) {
        return {
          allowed: false,
          remaining: 0,
          resetAt,
        };
      }

      return {
        allowed: true,
        remaining: limit - current,
        resetAt,
      };
    } catch (err) {
      // Redis failure → fail open (allow request)
      this.log.warn(`[RateLimiter] Redis error: ${err.message}, failing open`);
      return { allowed: true, remaining: -1, resetAt: 0 };
    }
  }
}
