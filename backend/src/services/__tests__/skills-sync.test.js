import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../yaml-parser.js', () => ({
  parseYaml: vi.fn((str) => JSON.parse(str)),
}));

import SkillsSync from '../skills-sync.js';
import { createMockFastify } from '../../../test/helpers/mock-fastify.js';

describe('SkillsSync', () => {
  let svc;
  let fastify;
  let col;

  beforeEach(async () => {
    fastify = createMockFastify();
    svc = new SkillsSync(fastify);
    await svc.init();
    col = fastify.mongo.collection('skills');
    vi.clearAllMocks();
  });

  describe('get', () => {
    it('returns skill by name from cache', async () => {
      await svc.upskill('my-skill', { description: 'A skill', status: 'online' });

      const result = svc.get('my-skill');

      expect(result).not.toBeNull();
      expect(result.name).toBe('my-skill');
      expect(result.description).toBe('A skill');
    });

    it('returns null for unknown skill', () => {
      const result = svc.get('nonexistent');
      expect(result).toBeNull();
    });
  });

  describe('list', () => {
    beforeEach(async () => {
      await svc.upskill('skill-a', { status: 'online' });
      await svc.upskill('skill-b', { status: 'offline' });
      await svc.upskill('skill-c', { status: 'online' });
    });

    it('returns all skills when no status filter', () => {
      const result = svc.list();
      expect(result).toHaveLength(3);
    });

    it('filters by status', () => {
      const online = svc.list('online');
      expect(online).toHaveLength(2);
      expect(online.every((s) => s.status === 'online')).toBe(true);
    });

    it('returns empty array when no match', () => {
      const result = svc.list('deprecated');
      expect(result).toHaveLength(0);
    });
  });

  describe('upskill', () => {
    it('upserts to MongoDB and updates cache', async () => {
      const result = await svc.upskill('new-skill', {
        description: 'New skill',
        status: 'online',
      });

      expect(col.updateOne).toHaveBeenCalledWith(
        { name: 'new-skill' },
        expect.objectContaining({
          $set: expect.objectContaining({ name: 'new-skill', description: 'New skill' }),
          $setOnInsert: expect.objectContaining({ created_at: expect.any(String) }),
        }),
        { upsert: true },
      );

      expect(svc.get('new-skill')).not.toBeNull();
      expect(result.name).toBe('new-skill');
    });

    it('sets source to "api" by default', async () => {
      const result = await svc.upskill('test-skill', { status: 'online' });

      expect(result.source).toBe('api');
    });

    it('preserves provided source', async () => {
      const result = await svc.upskill('gitlab-skill', { source: 'gitlab', status: 'online' });

      expect(result.source).toBe('gitlab');
    });

    it('sets synced_at timestamp', async () => {
      const before = new Date().toISOString();
      const result = await svc.upskill('test-skill', { status: 'online' });
      const after = new Date().toISOString();

      expect(result.synced_at).toBeDefined();
      expect(result.synced_at >= before).toBe(true);
      expect(result.synced_at <= after).toBe(true);
    });

    it('sets updated_at timestamp', async () => {
      const result = await svc.upskill('test-skill', { status: 'online' });

      expect(result.updated_at).toBeDefined();
    });
  });

  describe('remove', () => {
    it('deletes from MongoDB and cache', async () => {
      await svc.upskill('to-remove', { status: 'online' });
      expect(svc.get('to-remove')).not.toBeNull();

      const result = await svc.remove('to-remove');

      expect(result).toBe(true);
      expect(svc.get('to-remove')).toBeNull();
      expect(col.deleteOne).toHaveBeenCalledWith({ name: 'to-remove' });
    });

    it('returns false for nonexistent skill', async () => {
      const result = await svc.remove('nonexistent');
      expect(result).toBe(false);
    });
  });

  describe('loadFromDB', () => {
    it('clears and reloads cache from MongoDB', async () => {
      // Add a skill to cache manually
      svc.skills.set('stale-skill', { name: 'stale-skill', status: 'offline' });

      // Insert a different skill into MongoDB
      await col.insertOne({ name: 'fresh-skill', status: 'online', description: 'From DB' });

      await svc.loadFromDB();

      // stale-skill should be gone
      expect(svc.get('stale-skill')).toBeNull();
      // fresh-skill should be loaded
      expect(svc.get('fresh-skill')).not.toBeNull();
      expect(svc.get('fresh-skill').description).toBe('From DB');
    });

    it('loads all documents from the collection', async () => {
      await col.insertOne({ name: 's1', status: 'online' });
      await col.insertOne({ name: 's2', status: 'offline' });
      await col.insertOne({ name: 's3', status: 'online' });

      await svc.loadFromDB();

      expect(svc.list()).toHaveLength(3);
    });
  });
});
