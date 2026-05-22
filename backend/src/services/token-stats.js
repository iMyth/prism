export default class TokenStatsService {
  constructor(fastify) {
    this.redis = fastify.redis;
  }

  /**
   * Record token usage for a user/model. Uses Redis HINCRBY for atomic accumulation.
   * Keys: token:stats:{userId}:daily:{YYYY-MM-DD}
   * Fields: {model}:prompt, {model}:completion, {model}:total
   */
  async record(userId, model, promptTokens, completionTokens) {
    const date = new Date().toISOString().slice(0, 10);
    const key = `token:stats:${userId}:daily:${date}`;
    const total = (promptTokens || 0) + (completionTokens || 0);

    const pipe = this.redis.multi();
    pipe.hIncrBy(key, `${model}:prompt`, promptTokens);
    pipe.hIncrBy(key, `${model}:completion`, completionTokens);
    pipe.hIncrBy(key, `${model}:total`, total);
    pipe.expire(key, 86400 * 90); // 90 day TTL
    await pipe.exec();
  }

  /**
   * Get aggregated token stats for a user across all tracked dates.
   */
  async getUserStats(userId) {
    const pattern = `token:stats:${userId}:daily:*`;
    const keys = await this.scanKeys(pattern);
    return this._aggregateFromKeys(keys);
  }

  /**
   * List all users with their total token usage, sorted by consumption.
   */
  async getAllUserStats(dateRange = 'all') {
    const datePattern = dateRange === 'all' ? '*' : `${dateRange}`;
    const pattern = `token:stats:*:daily:${datePattern}`;
    const keys = await this.scanKeys(pattern);

    // Group keys by userId
    const userKeys = new Map();
    for (const key of keys) {
      // token:stats:{userId}:daily:{date}
      const parts = key.split(':');
      if (parts.length >= 5 && parts[0] === 'token' && parts[1] === 'stats') {
        const userId = parts.slice(2, -2).join(':'); // handle userIds with colons
        if (!userKeys.has(userId)) userKeys.set(userId, []);
        userKeys.get(userId).push(key);
      }
    }

    const users = [];
    let globalPrompt = 0, globalCompletion = 0, globalTotal = 0;

    for (const [userId, uKeys] of userKeys) {
      const stats = await this._aggregateFromKeys(uKeys);
      users.push({ userId, ...stats });
      globalPrompt += stats.prompt;
      globalCompletion += stats.completion;
      globalTotal += stats.total;
    }

    // Sort by total descending
    users.sort((a, b) => b.total - a.total);

    return { users, total_users: users.length, global_prompt: globalPrompt, global_completion: globalCompletion, global_total: globalTotal };
  }

  /**
   * Aggregate token stats from a list of Redis keys.
   */
  async _aggregateFromKeys(keys) {
    let prompt = 0, completion = 0, total = 0;
    const daily = [];

    for (const key of keys) {
      const vals = await this.redis.hGetAll(key);
      const date = key.split(':').pop();
      let dPrompt = 0, dCompletion = 0, dTotal = 0;

      for (const [field, value] of Object.entries(vals)) {
        const n = parseInt(value, 10);
        if (field.endsWith(':prompt')) dPrompt += n;
        else if (field.endsWith(':completion')) dCompletion += n;
        else if (field.endsWith(':total')) dTotal += n;
      }

      prompt += dPrompt;
      completion += dCompletion;
      total += dTotal;
      daily.push({ date, prompt: dPrompt, completion: dCompletion, total: dTotal });
    }

    return { prompt, completion, total, daily: daily.sort((a, b) => b.date.localeCompare(a.date)) };
  }

  /**
   * Scan Redis keys matching a pattern.
   */
  async scanKeys(pattern) {
    const keys = [];
    let cursor = 0;
    do {
      const result = await this.redis.scan(cursor, { MATCH: pattern, COUNT: 100 });
      cursor = result.cursor;
      keys.push(...result.keys);
    } while (cursor !== 0);
    return keys;
  }
}
