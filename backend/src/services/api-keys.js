/**
 * ApiKeysService — manages persistent scoped API keys.
 * MongoDB stores metadata (for listing/management).
 * Redis stores the validation payload (for fast auth lookups).
 */

import crypto from 'node:crypto';

const COLLECTION = 'api_keys';

export default class ApiKeysService {
  constructor(fastify) {
    this.fastify = fastify;
    this.col = null;
  }

  async init() {
    this.col = this.fastify.mongo.collection(COLLECTION);
    await this.col.createIndex({ key_hash: 1 }, { unique: true });
    await this.col.createIndex({ created_by: 1 });
    await this.col.createIndex({ revoked: 1 });
    this.fastify.log.info('[ApiKeys] initialized');
  }

  /**
   * Create a new scoped API key.
   * @param {object} opts
   * @param {string} opts.name         - human-readable name
   * @param {object} opts.scopes       - { apis: string[], llm_proxy: boolean, admin: boolean }
   * @param {number} [opts.expiresInDays] - null/0 = permanent
   * @param {string} opts.createdBy    - who created this key
   * @param {string[]} [opts.defaultTools] - default gateway_tools for chat completions
   * @returns {Promise<{ key: string, doc: object }>} raw key (shown once) + metadata doc
   */
  async create({ name, scopes, expiresInDays, createdBy, defaultTools }) {
    if (!this.col) await this.init();

    // Generate key
    const rawKey = `sk_${crypto.randomBytes(24).toString('hex')}`;
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
    const keyPreview = `${rawKey.slice(0, 8)}...${rawKey.slice(-4)}`;

    // Compute expiry
    const now = new Date();
    let expiresAt = null;
    let redisTtl = null;
    if (expiresInDays && expiresInDays > 0) {
      expiresAt = new Date(now.getTime() + expiresInDays * 86400000);
      redisTtl = expiresInDays * 86400;
    }

    // Default scopes
    const finalScopes = {
      apis: scopes?.apis ?? ['*'],
      llm_proxy: scopes?.llm_proxy ?? true,
      admin: scopes?.admin ?? false,
    };

    // Derive roles from scopes
    const roles = finalScopes.admin ? ['admin'] : ['developer'];

    // MongoDB doc (no raw key)
    const doc = {
      key_hash: keyHash,
      key_preview: keyPreview,
      name: name || 'Unnamed Key',
      type: 'scoped',
      scopes: finalScopes,
      roles,
      default_tools: defaultTools ?? [],
      created_by: createdBy || 'admin',
      created_at: now,
      expires_at: expiresAt,
      last_used_at: null,
      revoked: false,
    };

    await this.col.insertOne(doc);

    // Redis entry (for fast auth lookup)
    const redisValue = {
      id: `key:${doc._id}`,
      name: doc.name,
      type: 'scoped',
      scopes: finalScopes,
      roles,
      default_tools: defaultTools ?? [],
    };

    const redisCmd = redisTtl
      ? ['SET', `api_key:${rawKey}`, JSON.stringify(redisValue), 'EX', String(redisTtl)]
      : ['SET', `api_key:${rawKey}`, JSON.stringify(redisValue)];

    await this.fastify.redis.sendCommand(redisCmd);

    this.fastify.log.info(`[ApiKeys] created "${doc.name}" (${keyPreview})`);

    return {
      key: rawKey,
      doc: { ...doc, _id: doc._id.toString() },
    };
  }

  /**
   * List all API keys (metadata only, no raw keys).
   */
  async list() {
    if (!this.col) await this.init();
    return this.col
      .find({}, { projection: { key_hash: 0 } })
      .sort({ created_at: -1 })
      .toArray();
  }

  /**
   * Revoke an API key by ID.
   * Marks as revoked in MongoDB and deletes from Redis.
   */
  async revoke(id, revokedBy) {
    if (!this.col) await this.init();

    const { ObjectId } = await import('mongodb');
    const doc = await this.col.findOne({ _id: new ObjectId(id) });
    if (!doc) return null;

    // Mark as revoked
    await this.col.updateOne(
      { _id: new ObjectId(id) },
      { $set: { revoked: true, revoked_at: new Date(), revoked_by: revokedBy || 'admin' } },
    );

    // Delete from Redis — we need to find the Redis key
    // Since we can't reverse the hash, we'll scan (acceptable for key management)
    const keys = await this._findRedisKeysByDocId(id);
    for (const key of keys) {
      await this.fastify.redis.del(key);
    }

    this.fastify.log.info(`[ApiKeys] revoked "${doc.name}" (${doc.key_preview})`);
    return { name: doc.name, key_preview: doc.key_preview };
  }

  /**
   * Update API key metadata (name and/or default_tools).
   * Updates both MongoDB and Redis to keep auth cache in sync.
   */
  async update(id, { name, defaultTools }) {
    if (!this.col) await this.init();

    const { ObjectId } = await import('mongodb');
    const doc = await this.col.findOne({ _id: new ObjectId(id) });
    if (!doc || doc.revoked) return null;

    const updates = {};
    if (name !== undefined) updates.name = name;
    if (defaultTools !== undefined) updates.default_tools = defaultTools;

    if (Object.keys(updates).length === 0) return doc;

    await this.col.updateOne(
      { _id: new ObjectId(id) },
      { $set: updates },
    );

    // Sync Redis cache
    const redisKeys = await this._findRedisKeysByDocId(id);
    for (const key of redisKeys) {
      const val = await this.fastify.redis.get(key);
      if (val) {
        try {
          const parsed = JSON.parse(val);
          if (name !== undefined) parsed.name = name;
          if (defaultTools !== undefined) parsed.default_tools = defaultTools;

          const ttl = await this.fastify.redis.ttl(key);
          if (ttl > 0) {
            await this.fastify.redis.set(key, JSON.stringify(parsed), 'EX', ttl);
          } else {
            await this.fastify.redis.set(key, JSON.stringify(parsed));
          }
        } catch {
          // Skip corrupted entries
        }
      }
    }

    this.fastify.log.info(`[ApiKeys] updated "${doc.name}" (${doc.key_preview}): ${Object.keys(updates).join(', ')}`);
    return { ...doc, ...updates };
  }

  /**
   * Find Redis keys that belong to a specific MongoDB doc.
   * Scans api_key:* entries and matches by doc ID in the value.
   */
  async _findRedisKeysByDocId(docId) {
    const matched = [];
    let cursor = 0;

    do {
      const result = await this.fastify.redis.scan(cursor, {
        MATCH: 'api_key:*',
        COUNT: 100,
      });
      cursor = result.cursor;

      for (const key of result.keys) {
        const val = await this.fastify.redis.get(key);
        if (val) {
          try {
            const parsed = JSON.parse(val);
            if (parsed.id === `key:${docId}`) {
              matched.push(key);
            }
          } catch {
            // ignore parse errors
          }
        }
      }
    } while (cursor !== 0);

    return matched;
  }
}
