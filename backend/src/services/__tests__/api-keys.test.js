import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('node:crypto', () => ({
  default: {
    randomBytes: vi.fn(() => ({
      toString: () => 'aabbccdd11223344aabbccdd11223344aabbccdd11223344',
    })),
    createHash: vi.fn(() => ({
      update: vi.fn().mockReturnThis(),
      digest: vi.fn(() => 'sha256hash_aabbccdd11223344'),
    })),
  },
}));

vi.mock('mongodb', () => ({
  ObjectId: class {
    constructor(id) { this._id = id; }
    toString() { return this._id; }
  },
}));

import ApiKeysService from '../api-keys.js';
import { createMockFastify } from '../../../test/helpers/mock-fastify.js';

describe('ApiKeysService', () => {
  let svc;
  let fastify;
  let redis;
  let col;

  beforeEach(async () => {
    fastify = createMockFastify();
    redis = fastify.redis;
    svc = new ApiKeysService(fastify);
    await svc.init();
    col = fastify.mongo.collection('api_keys');
    vi.clearAllMocks();
  });

  describe('create', () => {
    it('generates key starting with sk_', async () => {
      const result = await svc.create({
        name: 'Test Key',
        scopes: { apis: ['*'], llm_proxy: true, admin: false },
        createdBy: 'admin',
      });

      expect(result.key).toMatch(/^sk_/);
    });

    it('stores hash not raw key in MongoDB', async () => {
      const result = await svc.create({
        name: 'Test Key',
        scopes: {},
        createdBy: 'admin',
      });

      const insertedDoc = col.insertOne.mock.calls[0][0];
      expect(insertedDoc.key_hash).toBe('sha256hash_aabbccdd11223344');
      expect(insertedDoc.key_hash).not.toBe(result.key);
    });

    it('stores key_preview with first 8 and last 4 chars', async () => {
      const result = await svc.create({
        name: 'Test Key',
        scopes: {},
        createdBy: 'admin',
      });

      const insertedDoc = col.insertOne.mock.calls[0][0];
      const rawKey = result.key;
      expect(insertedDoc.key_preview).toBe(`${rawKey.slice(0, 8)}...${rawKey.slice(-4)}`);
    });

    it('stores key in Redis via sendCommand', async () => {
      await svc.create({
        name: 'Test Key',
        scopes: {},
        createdBy: 'admin',
      });

      expect(redis.sendCommand).toHaveBeenCalledTimes(1);
      const cmd = redis.sendCommand.mock.calls[0][0];
      expect(cmd[0]).toBe('SET');
      expect(cmd[1]).toMatch(/^api_key:sk_/);
    });

    it('applies TTL when expiresInDays is provided', async () => {
      await svc.create({
        name: 'Expiring Key',
        scopes: {},
        expiresInDays: 30,
        createdBy: 'admin',
      });

      const cmd = redis.sendCommand.mock.calls[0][0];
      expect(cmd).toContain('EX');
      const exIdx = cmd.indexOf('EX');
      expect(cmd[exIdx + 1]).toBe(String(30 * 86400));
    });

    it('does not include TTL when no expiry', async () => {
      await svc.create({
        name: 'Permanent Key',
        scopes: {},
        createdBy: 'admin',
      });

      const cmd = redis.sendCommand.mock.calls[0][0];
      expect(cmd).not.toContain('EX');
    });

    it('derives admin roles from scopes', async () => {
      await svc.create({
        name: 'Admin Key',
        scopes: { admin: true },
        createdBy: 'admin',
      });

      const insertedDoc = col.insertOne.mock.calls[0][0];
      expect(insertedDoc.roles).toEqual(['admin']);
    });

    it('derives developer roles for non-admin scopes', async () => {
      await svc.create({
        name: 'Dev Key',
        scopes: { admin: false },
        createdBy: 'admin',
      });

      const insertedDoc = col.insertOne.mock.calls[0][0];
      expect(insertedDoc.roles).toEqual(['developer']);
    });

    it('stores default_tools in both MongoDB and Redis', async () => {
      const tools = ['tool_a', 'tool_b'];
      await svc.create({
        name: 'Key with tools',
        scopes: {},
        createdBy: 'admin',
        defaultTools: tools,
      });

      const insertedDoc = col.insertOne.mock.calls[0][0];
      expect(insertedDoc.default_tools).toEqual(tools);

      const cmd = redis.sendCommand.mock.calls[0][0];
      const redisValue = JSON.parse(cmd[2]);
      expect(redisValue.default_tools).toEqual(tools);
    });
  });

  describe('list', () => {
    it('excludes key_hash from results via projection', async () => {
      await col.insertOne({ name: 'Key 1', key_hash: 'secret' });

      await svc.list();

      expect(col.find).toHaveBeenCalledWith({}, { projection: { key_hash: 0 } });
    });

    it('returns all keys', async () => {
      await col.insertOne({ name: 'Key 1', key_hash: 'hash1' });
      await col.insertOne({ name: 'Key 2', key_hash: 'hash2' });

      const result = await svc.list();
      expect(result).toHaveLength(2);
    });
  });

  describe('revoke', () => {
    it('marks key as revoked in MongoDB', async () => {
      await col.insertOne({ _id: 'doc123', name: 'My Key', key_preview: 'sk_aabb...3344' });

      const result = await svc.revoke('doc123', 'admin');

      expect(result).toEqual({ name: 'My Key', key_preview: 'sk_aabb...3344' });
      expect(col.updateOne).toHaveBeenCalledWith(
        { _id: expect.anything() },
        { $set: expect.objectContaining({ revoked: true }) },
      );
    });

    it('deletes Redis entries found by doc ID', async () => {
      await col.insertOne({ _id: 'doc123', name: 'My Key', key_preview: 'sk_aabb...3344' });

      // Mock _findRedisKeysByDocId to return some keys
      vi.spyOn(svc, '_findRedisKeysByDocId').mockResolvedValue(['api_key:sk_test1', 'api_key:sk_test2']);

      await svc.revoke('doc123', 'admin');

      expect(redis.del).toHaveBeenCalledWith('api_key:sk_test1');
      expect(redis.del).toHaveBeenCalledWith('api_key:sk_test2');
    });

    it('returns null for nonexistent key', async () => {
      const result = await svc.revoke('nonexistent', 'admin');
      expect(result).toBeNull();
    });
  });

  describe('update', () => {
    it('updates name in MongoDB and syncs Redis', async () => {
      await col.insertOne({
        _id: 'doc456',
        name: 'Old Name',
        key_preview: 'sk_aabb...3344',
        revoked: false,
        default_tools: [],
      });

      vi.spyOn(svc, '_findRedisKeysByDocId').mockResolvedValue(['api_key:sk_test']);
      redis.get.mockResolvedValue(JSON.stringify({ id: 'key:doc456', name: 'Old Name', default_tools: [] }));
      redis.ttl.mockResolvedValue(-1);

      const result = await svc.update('doc456', { name: 'New Name' });

      expect(result.name).toBe('New Name');
      expect(col.updateOne).toHaveBeenCalledWith(
        { _id: expect.anything() },
        { $set: { name: 'New Name' } },
      );
      // Redis should be updated
      expect(redis.set).toHaveBeenCalled();
    });

    it('returns null for nonexistent key', async () => {
      const result = await svc.update('nonexistent', { name: 'X' });
      expect(result).toBeNull();
    });

    it('returns existing doc if no updates provided', async () => {
      await col.insertOne({
        _id: 'doc789',
        name: 'My Key',
        revoked: false,
      });

      const result = await svc.update('doc789', {});
      expect(result.name).toBe('My Key');
    });
  });

  describe('_findRedisKeysByDocId', () => {
    it('scans api_key:* and matches by doc ID in value', async () => {
      redis.scan.mockResolvedValue({
        cursor: 0,
        keys: ['api_key:sk_abc', 'api_key:sk_def'],
      });
      redis.get
        .mockResolvedValueOnce(JSON.stringify({ id: 'key:target_doc', name: 'Match' }))
        .mockResolvedValueOnce(JSON.stringify({ id: 'key:other_doc', name: 'No Match' }));

      const result = await svc._findRedisKeysByDocId('target_doc');

      expect(result).toEqual(['api_key:sk_abc']);
    });

    it('paginates through multiple scan results', async () => {
      redis.scan
        .mockResolvedValueOnce({ cursor: 1, keys: ['api_key:sk_a'] })
        .mockResolvedValueOnce({ cursor: 0, keys: ['api_key:sk_b'] });
      redis.get
        .mockResolvedValueOnce(JSON.stringify({ id: 'key:doc1', name: 'A' }))
        .mockResolvedValueOnce(JSON.stringify({ id: 'key:doc1', name: 'B' }));

      const result = await svc._findRedisKeysByDocId('doc1');

      expect(result).toEqual(['api_key:sk_a', 'api_key:sk_b']);
      expect(redis.scan).toHaveBeenCalledTimes(2);
    });

    it('handles corrupt JSON values gracefully', async () => {
      redis.scan.mockResolvedValue({
        cursor: 0,
        keys: ['api_key:sk_corrupt', 'api_key:sk_good'],
      });
      redis.get
        .mockResolvedValueOnce('not-valid-json{{{')
        .mockResolvedValueOnce(JSON.stringify({ id: 'key:doc1', name: 'Good' }));

      const result = await svc._findRedisKeysByDocId('doc1');

      expect(result).toEqual(['api_key:sk_good']);
    });
  });
});
