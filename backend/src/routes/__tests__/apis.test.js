import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { buildTestApp } from '../../../test/helpers/test-app.js';
import apiRoutes from '../apis.js';

describe('Admin API CRUD routes', () => {
  let app;
  let mockRegistry;
  let mockExecutor;

  beforeEach(async () => {
    mockRegistry = {
      list: vi.fn().mockResolvedValue([]),
      get: vi.fn(),
      register: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    };

    mockExecutor = {
      execute: vi.fn(),
    };

    app = await buildTestApp(apiRoutes, {
      decorate: {
        apiRegistry: mockRegistry,
        apiExecutor: mockExecutor,
      },
    });
  });

  afterEach(async () => {
    await app.close();
  });

  const validApiPayload = {
    name: 'test_api',
    description: 'A test API',
    endpoint: { url: 'https://example.com/api', method: 'POST' },
  };

  // ===== List =====

  describe('GET /api/admin/apis', () => {
    it('lists all APIs', async () => {
      mockRegistry.list.mockResolvedValue([
        { name: 'api_one', description: 'First' },
        { name: 'api_two', description: 'Second' },
      ]);

      const res = await app.inject({
        method: 'GET',
        url: '/api/admin/apis',
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body).toHaveLength(2);
      expect(body[0].name).toBe('api_one');
      expect(mockRegistry.list).toHaveBeenCalledWith({});
    });

    it('filters by status', async () => {
      mockRegistry.list.mockResolvedValue([
        { name: 'active_api', status: 'active' },
      ]);

      const res = await app.inject({
        method: 'GET',
        url: '/api/admin/apis?status=active',
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body).toHaveLength(1);
      expect(body[0].status).toBe('active');
      expect(mockRegistry.list).toHaveBeenCalledWith({ status: 'active' });
    });
  });

  // ===== Get =====

  describe('GET /api/admin/apis/:name', () => {
    it('returns API', async () => {
      mockRegistry.get.mockResolvedValue({
        name: 'test_api',
        description: 'A test API',
        status: 'active',
      });

      const res = await app.inject({
        method: 'GET',
        url: '/api/admin/apis/test_api',
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.name).toBe('test_api');
      expect(body.description).toBe('A test API');
      expect(mockRegistry.get).toHaveBeenCalledWith('test_api');
    });

    it('returns 404', async () => {
      mockRegistry.get.mockResolvedValue(null);

      const res = await app.inject({
        method: 'GET',
        url: '/api/admin/apis/nonexistent',
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error).toBe('API not found');
    });
  });

  // ===== Create =====

  describe('POST /api/admin/apis', () => {
    it('registers new API (201)', async () => {
      mockRegistry.register.mockResolvedValue({
        name: 'test_api',
        description: 'A test API',
        endpoint: { url: 'https://example.com/api', method: 'POST' },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/api/admin/apis',
        payload: validApiPayload,
      });

      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.message).toBe('API registered');
      expect(body.name).toBe('test_api');
      expect(body.api).toBeDefined();
      expect(mockRegistry.register).toHaveBeenCalledWith(
        { ...validApiPayload, namespace: 'default' },
        'test-user',
      );
    });

    it('returns 400 for invalid name', async () => {
      // Name starting with digit violates the ^[a-z][a-z0-9_]{1,63}$ pattern
      const res = await app.inject({
        method: 'POST',
        url: '/api/admin/apis',
        payload: {
          name: '123invalid',
          description: 'Bad name',
          endpoint: { url: 'https://example.com', method: 'GET' },
        },
      });

      expect(res.statusCode).toBe(400);
    });
  });

  // ===== Update =====

  describe('PUT /api/admin/apis/:name', () => {
    it('updates API', async () => {
      mockRegistry.update.mockResolvedValue({
        name: 'test_api',
        description: 'Updated description',
      });

      const res = await app.inject({
        method: 'PUT',
        url: '/api/admin/apis/test_api',
        payload: { description: 'Updated description' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.message).toBe('API updated');
      expect(body.name).toBe('test_api');
      expect(mockRegistry.update).toHaveBeenCalledWith('test_api', {
        description: 'Updated description',
      });
    });

    it('returns 404 for unknown API', async () => {
      mockRegistry.update.mockResolvedValue(null);

      const res = await app.inject({
        method: 'PUT',
        url: '/api/admin/apis/nonexistent',
        payload: { description: 'Does not exist' },
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error).toBe('API not found');
    });
  });

  // ===== Delete =====

  describe('DELETE /api/admin/apis/:name', () => {
    it('removes API (204)', async () => {
      mockRegistry.remove.mockResolvedValue(true);

      const res = await app.inject({
        method: 'DELETE',
        url: '/api/admin/apis/test_api',
      });

      expect(res.statusCode).toBe(204);
      expect(mockRegistry.remove).toHaveBeenCalledWith('test_api');
    });

    it('returns 404 for unknown API', async () => {
      mockRegistry.remove.mockResolvedValue(false);

      const res = await app.inject({
        method: 'DELETE',
        url: '/api/admin/apis/nonexistent',
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error).toBe('API not found');
    });
  });
});
