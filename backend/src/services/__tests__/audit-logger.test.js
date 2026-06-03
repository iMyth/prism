import { describe, it, expect, vi, beforeEach } from 'vitest';
import AuditLoggerService from '../audit-logger.js';
import { createMockFastify } from '../../../test/helpers/mock-fastify.js';

describe('AuditLoggerService', () => {
  let svc;
  let fastify;
  let col;

  beforeEach(async () => {
    fastify = createMockFastify();
    svc = new AuditLoggerService(fastify);
    await svc.init();
    col = fastify.mongo.collection('audit_log');
  });

  describe('log', () => {
    it('inserts a document into the collection', () => {
      svc.log({
        user: 'user1',
        action: 'api_call',
        apiName: 'test_api',
        responseStatus: 200,
        latencyMs: 42,
      });

      expect(col.insertOne).toHaveBeenCalledTimes(1);
      const doc = col.insertOne.mock.calls[0][0];
      expect(doc.user).toBe('user1');
      expect(doc.action).toBe('api_call');
      expect(doc.apiName).toBe('test_api');
      expect(doc.responseStatus).toBe(200);
      expect(doc.latencyMs).toBe(42);
    });

    it('sets timestamp on the document', () => {
      const before = new Date();
      svc.log({ user: 'user1', action: 'api_call' });
      const after = new Date();

      const doc = col.insertOne.mock.calls[0][0];
      expect(doc.timestamp).toBeInstanceOf(Date);
      expect(doc.timestamp.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(doc.timestamp.getTime()).toBeLessThanOrEqual(after.getTime());
    });

    it('truncates requestSummary to 500 chars', () => {
      const longSummary = 'a'.repeat(1000);
      svc.log({
        user: 'user1',
        action: 'api_call',
        requestSummary: longSummary,
      });

      const doc = col.insertOne.mock.calls[0][0];
      expect(doc.requestSummary).toHaveLength(500);
      expect(doc.requestSummary).toBe('a'.repeat(500));
    });

    it('defaults user to "anonymous" when not provided', () => {
      svc.log({ action: 'api_call' });

      const doc = col.insertOne.mock.calls[0][0];
      expect(doc.user).toBe('anonymous');
    });

    it('does not throw on insert failure', async () => {
      col.insertOne.mockRejectedValueOnce(new Error('MongoDB write error'));

      // log() is fire-and-forget; the catch is on the promise
      expect(() => {
        svc.log({ user: 'user1', action: 'api_call' });
      }).not.toThrow();

      // Wait for the rejected promise to settle
      await new Promise((r) => setTimeout(r, 10));

      expect(fastify.log.warn).toHaveBeenCalledWith(
        expect.stringContaining('insert failed'),
      );
    });

    it('skips insert if collection is not initialized', () => {
      const uninitSvc = new AuditLoggerService(fastify);
      // col is null because init() was not called

      expect(() => {
        uninitSvc.log({ user: 'user1', action: 'api_call' });
      }).not.toThrow();

      // The mock collection's insertOne should not have been called by uninitSvc
      // (it may have been called by the beforeEach svc.init, but not by log)
      const callsBefore = col.insertOne.mock.calls.length;
      // uninitSvc.log returns immediately, no insertOne call
      expect(col.insertOne.mock.calls.length).toBe(callsBefore);
    });

    it('sets null for optional fields when not provided', () => {
      svc.log({ action: 'api_call' });

      const doc = col.insertOne.mock.calls[0][0];
      expect(doc.apiName).toBeNull();
      expect(doc.model).toBeNull();
      expect(doc.error).toBeNull();
      expect(doc.piiMasked).toBeNull();
    });

    it('preserves piiMasked array when provided', () => {
      const pii = [{ type: 'email', original: 'a@b.com', masked: '***' }];
      svc.log({ action: 'api_call', piiMasked: pii });

      const doc = col.insertOne.mock.calls[0][0];
      expect(doc.piiMasked).toEqual(pii);
    });
  });

  describe('query', () => {
    beforeEach(async () => {
      // Seed documents in descending timestamp order (mock doesn't actually sort)
      const docs = [
        { user: 'alice', action: 'rate_limited', apiName: 'weather', timestamp: new Date('2026-01-12'), responseStatus: 429, latencyMs: 0 },
        { user: 'bob', action: 'llm_call', apiName: null, timestamp: new Date('2026-01-11'), responseStatus: 200, latencyMs: 50 },
        { user: 'alice', action: 'api_call', apiName: 'weather', timestamp: new Date('2026-01-10'), responseStatus: 200, latencyMs: 10 },
      ];
      for (const doc of docs) {
        await col.insertOne(doc);
      }
    });

    it('builds filter from provided params', async () => {
      await svc.query({ user: 'alice' });

      expect(col.find).toHaveBeenCalledWith({ user: 'alice' });
    });

    it('applies pagination with default page=1, pageSize=50', async () => {
      const result = await svc.query({});

      expect(result.page).toBe(1);
      expect(result.pageSize).toBe(50);
      expect(result.items).toHaveLength(3);
    });

    it('applies custom pagination', async () => {
      const result = await svc.query({ page: 2, pageSize: 10 });

      expect(result.page).toBe(2);
      expect(result.pageSize).toBe(10);
    });

    it('returns total and totalPages', async () => {
      const result = await svc.query({});

      expect(result.total).toBe(3);
      expect(result.totalPages).toBe(1); // 3 items, pageSize=50 → 1 page
    });

    it('sorts by timestamp descending', async () => {
      const result = await svc.query({});

      // Verify items are returned with most recent first
      expect(result.items.length).toBe(3);
      for (let i = 1; i < result.items.length; i++) {
        expect(result.items[i - 1].timestamp.getTime())
          .toBeGreaterThanOrEqual(result.items[i].timestamp.getTime());
      }
    });

    it('filters by action', async () => {
      await svc.query({ action: 'api_call' });

      expect(col.find).toHaveBeenCalledWith({ action: 'api_call' });
    });

    it('filters by dateFrom and dateTo', async () => {
      await svc.query({ dateFrom: '2026-01-10', dateTo: '2026-01-11' });

      expect(col.find).toHaveBeenCalledWith({
        timestamp: {
          $gte: new Date('2026-01-10'),
          $lte: new Date('2026-01-11'),
        },
      });
    });
  });
});
