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
      const [next, batch] = await this.redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
      cursor = parseInt(next, 10);
      keys.push(...batch);
    } while (cursor !== 0);
    return keys;
  }
}
