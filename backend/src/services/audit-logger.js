/**
 * AuditLoggerService — records all API calls and LLM calls for compliance.
 * MongoDB collection with TTL index (90-day auto-expiry).
 * Fire-and-forget: log() never throws to the caller.
 */

const COLLECTION = 'audit_log';

export default class AuditLoggerService {
  constructor(fastify) {
    this.fastify = fastify;
    this.col = null;
  }

  async init() {
    this.col = this.fastify.mongo.collection(COLLECTION);

    // TTL index: auto-delete after 90 days
    await this.col.createIndex(
      { timestamp: 1 },
      { expireAfterSeconds: 90 * 24 * 3600 },
    );

    // Query indexes
    await this.col.createIndex({ user: 1, timestamp: -1 });
    await this.col.createIndex({ action: 1, timestamp: -1 });
    await this.col.createIndex({ apiName: 1, timestamp: -1 });

    this.fastify.log.info('[AuditLogger] initialized with 90-day TTL index');
  }

  /**
   * Record an audit log entry (fire-and-forget).
   * @param {object} entry
   * @param {string} entry.user      - userId or IP
   * @param {string} entry.action    - "api_call" | "llm_call" | "rate_limited" | "circuit_open"
   * @param {string} [entry.apiName] - registered API name
   * @param {string} [entry.model]   - LLM model name
   * @param {string} [entry.requestSummary] - truncated params/prompt (max 500 chars)
   * @param {number} entry.responseStatus   - HTTP status code (0 for circuit open, 429 for rate limit)
   * @param {number} entry.latencyMs
   * @param {string} [entry.error]   - error message or null
   * @param {Array}  [entry.piiMasked] - PII hits that were masked (type + original + masked)
   */
  log(entry) {
    if (!this.col) return;

    const doc = {
      timestamp: new Date(),
      user: entry.user || 'anonymous',
      action: entry.action,
      apiName: entry.apiName || null,
      model: entry.model || null,
      requestSummary: (entry.requestSummary || '').slice(0, 500),
      responseStatus: entry.responseStatus ?? 0,
      latencyMs: entry.latencyMs ?? 0,
      error: entry.error || null,
      piiMasked: entry.piiMasked?.length ? entry.piiMasked : null,
    };

    this.col.insertOne(doc).catch((err) => {
      this.fastify.log.warn(`[AuditLogger] insert failed: ${err.message}`);
    });
  }

  /**
   * Query audit logs with filters and pagination.
   */
  async query({ user, action, apiName, dateFrom, dateTo, page = 1, pageSize = 50 } = {}) {
    if (!this.col) await this.init();

    const filter = {};
    if (user) filter.user = user;
    if (action) filter.action = action;
    if (apiName) filter.apiName = apiName;
    if (dateFrom || dateTo) {
      filter.timestamp = {};
      if (dateFrom) filter.timestamp.$gte = new Date(dateFrom);
      if (dateTo) filter.timestamp.$lte = new Date(dateTo);
    }

    const skip = (page - 1) * pageSize;

    const [items, total] = await Promise.all([
      this.col.find(filter)
        .sort({ timestamp: -1 })
        .skip(skip)
        .limit(pageSize)
        .toArray(),
      this.col.countDocuments(filter),
    ]);

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }
}
