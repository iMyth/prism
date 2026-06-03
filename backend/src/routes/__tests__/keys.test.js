import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { buildTestApp } from '../../../test/helpers/test-app.js';
import keyRoutes from '../keys.js';

describe('API Key CRUD routes', () => {
  let app;
  let mockApiKeys;

  beforeEach(async () => {
    mockApiKeys = {
      create: vi.fn().mockResolvedValue({
        key: 'sk_test123',
        doc: { _id: 'id1', name: 'Test Key' },
      }),
      list: vi.fn().mockResolvedValue([
        { _id: 'id1', name: 'Test Key', scopes: { apis: ['*'] } },
      ]),
      update: vi.fn(),
      revoke: vi.fn(),
    };

    app = await buildTestApp(keyRoutes, {
      decorate: { apiKeys: mockApiKeys },
    });
  });

  afterEach(async () => {
    await app.close();
  });

  describe('POST /api/keys', () => {
    it('creates API key', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/keys',
        payload: { name: 'Test Key' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.message).toBe('API key created');
      expect(body.key).toBe('sk_test123');
      expect(body.doc._id).toBe('id1');

      expect(mockApiKeys.create).toHaveBeenCalledWith({
        name: 'Test Key',
        scopes: undefined,
        expiresInDays: null,
        createdBy: 'test-user',
        defaultTools: undefined,
      });
    });
  });

  describe('GET /api/keys', () => {
    it('lists all keys', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/keys',
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body).toHaveLength(1);
      expect(body[0]._id).toBe('id1');
      expect(body[0].name).toBe('Test Key');
      expect(mockApiKeys.list).toHaveBeenCalled();
    });
  });

  describe('PATCH /api/keys/:id', () => {
    it('updates key name', async () => {
      mockApiKeys.update.mockResolvedValue({
        _id: 'id1',
        name: 'Updated Key',
      });

      const res = await app.inject({
        method: 'PATCH',
        url: '/api/keys/id1',
        payload: { name: 'Updated Key' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.message).toBe('API key updated');
      expect(body.name).toBe('Updated Key');
      expect(mockApiKeys.update).toHaveBeenCalledWith('id1', {
        name: 'Updated Key',
        defaultTools: undefined,
      });
    });

    it('returns 404 for nonexistent key', async () => {
      mockApiKeys.update.mockResolvedValue(null);

      const res = await app.inject({
        method: 'PATCH',
        url: '/api/keys/nonexistent',
        payload: { name: 'Ghost' },
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error).toBe('API key not found');
    });
  });

  describe('DELETE /api/keys/:id', () => {
    it('revokes key', async () => {
      mockApiKeys.revoke.mockResolvedValue({ _id: 'id1', revoked: true });

      const res = await app.inject({
        method: 'DELETE',
        url: '/api/keys/id1',
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.message).toBe('API key revoked');
      expect(mockApiKeys.revoke).toHaveBeenCalledWith('id1', 'test-user');
    });

    it('returns 404 for nonexistent key', async () => {
      mockApiKeys.revoke.mockResolvedValue(null);

      const res = await app.inject({
        method: 'DELETE',
        url: '/api/keys/nonexistent',
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error).toBe('API key not found');
    });

    it('passes user.id as revokedBy', async () => {
      mockApiKeys.revoke.mockResolvedValue({ _id: 'id1', revoked: true });

      await app.inject({
        method: 'DELETE',
        url: '/api/keys/id1',
      });

      // The second argument to revoke is request.user.id
      expect(mockApiKeys.revoke).toHaveBeenCalledWith('id1', 'test-user');
    });
  });
});
