import { describe, it, expect, vi, beforeEach } from 'vitest';
import ApiRegistryService from '../api-registry.js';
import { createMockFastify } from '../../../test/helpers/mock-fastify.js';

vi.mock('../../lib/schema-builder.js', () => ({
  buildInputSchema: vi.fn((params) => ({
    type: 'object',
    properties: Object.fromEntries((params || []).map((p) => [p.name, { type: 'string' }])),
  })),
}));

import { buildInputSchema } from '../../lib/schema-builder.js';

describe('ApiRegistryService', () => {
  let svc;
  let fastify;
  let col;

  beforeEach(async () => {
    fastify = createMockFastify();
    svc = new ApiRegistryService(fastify);
    await svc.init();
    col = fastify.mongo.collection('registered_apis');
    vi.clearAllMocks();
  });

  function validDefinition(overrides = {}) {
    return {
      name: 'test_api',
      display_name: 'Test API',
      description: 'A test API',
      endpoint: { url: 'https://api.example.com/test', method: 'GET', timeout: 5000 },
      parameters: [
        { name: 'query', in: 'query', required: true, description: 'Search query', schema: { type: 'string' } },
      ],
      roles: ['developer'],
      tags: ['test'],
      category: 'testing',
      status: 'active',
      ...overrides,
    };
  }

  describe('register', () => {
    it('rejects invalid name patterns', async () => {
      await expect(svc.register(validDefinition({ name: 'Invalid' }), 'admin'))
        .rejects.toThrow('Invalid name');
      await expect(svc.register(validDefinition({ name: '1starts_with_digit' }), 'admin'))
        .rejects.toThrow('Invalid name');
      await expect(svc.register(validDefinition({ name: 'a' }), 'admin'))
        .rejects.toThrow('Invalid name');
      await expect(svc.register(validDefinition({ name: 'has-dash' }), 'admin'))
        .rejects.toThrow('Invalid name');
    });

    it('accepts valid names', async () => {
      const doc = await svc.register(validDefinition({ name: 'valid_api' }), 'admin');
      expect(doc.name).toBe('valid_api');
    });

    it('accepts two-char name', async () => {
      const doc = await svc.register(validDefinition({ name: 'ab' }), 'admin');
      expect(doc.name).toBe('ab');
    });

    it('builds input_schema from parameters', async () => {
      const params = [
        { name: 'q', in: 'query', required: true, schema: { type: 'string' } },
      ];
      await svc.register(validDefinition({ parameters: params }), 'admin');

      expect(buildInputSchema).toHaveBeenCalledWith(params);
    });

    it('upserts to MongoDB', async () => {
      await svc.register(validDefinition(), 'admin');

      expect(col.updateOne).toHaveBeenCalledWith(
        { name: 'test_api' },
        expect.objectContaining({
          $set: expect.objectContaining({ name: 'test_api' }),
          $setOnInsert: expect.objectContaining({ created_at: expect.any(String) }),
        }),
        { upsert: true },
      );
    });

    it('updates in-memory cache', async () => {
      await svc.register(validDefinition(), 'admin');

      expect(svc.apis.has('test_api')).toBe(true);
      expect(svc.apis.get('test_api').name).toBe('test_api');
    });

    it('sets default values for optional fields', async () => {
      const doc = await svc.register({
        name: 'minimal_api',
        endpoint: { url: 'https://example.com' },
      }, 'admin');

      expect(doc.display_name).toBe('minimal_api');
      expect(doc.description).toBe('');
      expect(doc.endpoint.method).toBe('GET');
      expect(doc.status).toBe('active');
      expect(doc.created_by).toBe('admin');
    });
  });

  describe('list', () => {
    beforeEach(async () => {
      // Seed documents directly
      await col.insertOne({ name: 'api_a', status: 'active', tags: ['web'], category: 'tools', updated_at: '2026-01-01' });
      await col.insertOne({ name: 'api_b', status: 'inactive', tags: ['data'], category: 'analytics', updated_at: '2026-01-02' });
    });

    it('returns all APIs when no filters', async () => {
      const result = await svc.list();
      expect(result).toHaveLength(2);
    });

    it('filters by status', async () => {
      await svc.list({ status: 'active' });
      expect(col.find).toHaveBeenCalledWith({ status: 'active' });
    });

    it('filters by tag', async () => {
      await svc.list({ tag: 'web' });
      expect(col.find).toHaveBeenCalledWith({ tags: 'web' });
    });

    it('filters by category', async () => {
      await svc.list({ category: 'tools' });
      expect(col.find).toHaveBeenCalledWith({ category: 'tools' });
    });
  });

  describe('update', () => {
    beforeEach(async () => {
      await col.insertOne({
        name: 'test_api',
        status: 'active',
        description: 'old',
        parameters: [],
        input_schema: { type: 'object' },
        updated_at: '2026-01-01',
      });
      svc.apis.set('test_api', { name: 'test_api', status: 'active' });
    });

    it('rebuilds input_schema when parameters change', async () => {
      const newParams = [{ name: 'new_param', in: 'query', required: false, schema: { type: 'string' } }];
      await svc.update('test_api', { parameters: newParams });

      expect(buildInputSchema).toHaveBeenCalledWith(newParams);
    });

    it('does not rebuild schema when parameters not in patch', async () => {
      vi.clearAllMocks();
      await svc.update('test_api', { description: 'new description' });

      expect(buildInputSchema).not.toHaveBeenCalled();
    });

    it('removes from cache when status becomes inactive', async () => {
      await svc.update('test_api', { status: 'inactive' });

      expect(svc.apis.has('test_api')).toBe(false);
    });

    it('keeps in cache when status remains active', async () => {
      await svc.update('test_api', { description: 'updated' });

      expect(svc.apis.has('test_api')).toBe(true);
    });

    it('returns null for nonexistent API', async () => {
      const result = await svc.update('nonexistent', { description: 'test' });
      expect(result).toBeNull();
    });
  });

  describe('remove', () => {
    it('deletes from MongoDB and cache', async () => {
      await col.insertOne({ name: 'to_remove', status: 'active' });
      svc.apis.set('to_remove', { name: 'to_remove' });

      const result = await svc.remove('to_remove');

      expect(result).toBe(true);
      expect(svc.apis.has('to_remove')).toBe(false);
      expect(col.deleteOne).toHaveBeenCalledWith({ name: 'to_remove' });
    });

    it('returns false for nonexistent API', async () => {
      const result = await svc.remove('nonexistent');
      expect(result).toBe(false);
    });
  });

  describe('getToolsForUser', () => {
    beforeEach(() => {
      svc.apis.set('api_dev', {
        name: 'api_dev',
        description: 'Dev API',
        input_schema: { type: 'object' },
        roles: ['developer'],
        tags: ['dev'],
        category: 'tools',
      });
      svc.apis.set('api_admin', {
        name: 'api_admin',
        description: 'Admin API',
        input_schema: { type: 'object' },
        roles: ['admin'],
        tags: ['admin'],
        category: 'admin',
      });
    });

    it('returns tools matching user roles', () => {
      const tools = svc.getToolsForUser(['developer']);

      expect(tools).toHaveLength(1);
      expect(tools[0].name).toBe('api_dev');
    });

    it('admin sees all tools', () => {
      const tools = svc.getToolsForUser(['admin']);

      expect(tools).toHaveLength(2);
    });

    it('returns empty array for user with no matching roles', () => {
      const tools = svc.getToolsForUser(['viewer']);

      expect(tools).toHaveLength(0);
    });

    it('includes correct tool shape', () => {
      const tools = svc.getToolsForUser(['developer']);

      expect(tools[0]).toEqual({
        name: 'api_dev',
        description: 'Dev API',
        inputSchema: { type: 'object' },
        source: 'api',
        namespace: 'default',
        tags: ['dev'],
        category: 'tools',
      });
    });
  });

  describe('_hasAccess', () => {
    it('returns true when api has no roles (empty array)', () => {
      expect(svc._hasAccess({ roles: [] }, ['developer'])).toBe(true);
    });

    it('returns true when api has null roles', () => {
      expect(svc._hasAccess({ roles: null }, ['developer'])).toBe(true);
    });

    it('returns false when user has no roles', () => {
      expect(svc._hasAccess({ roles: ['developer'] }, [])).toBe(false);
    });

    it('returns false when user roles is null', () => {
      expect(svc._hasAccess({ roles: ['developer'] }, null)).toBe(false);
    });

    it('admin role bypasses all checks', () => {
      expect(svc._hasAccess({ roles: ['super_secret'] }, ['admin'])).toBe(true);
    });

    it('returns true on role intersection', () => {
      expect(svc._hasAccess({ roles: ['developer', 'tester'] }, ['developer'])).toBe(true);
    });

    it('returns false when no role intersection', () => {
      expect(svc._hasAccess({ roles: ['admin'] }, ['developer'])).toBe(false);
    });
  });

  describe('isApiTool', () => {
    it('returns true for cached API', () => {
      svc.apis.set('my_api', { name: 'my_api' });
      expect(svc.isApiTool('my_api')).toBe(true);
    });

    it('returns false for unknown API', () => {
      expect(svc.isApiTool('unknown')).toBe(false);
    });
  });

  describe('getApi', () => {
    it('returns cached API definition', () => {
      const def = { name: 'my_api', endpoint: { url: 'http://test' } };
      svc.apis.set('my_api', def);
      expect(svc.getApi('my_api')).toEqual(def);
    });

    it('returns null for unknown API', () => {
      expect(svc.getApi('unknown')).toBeNull();
    });
  });
});
