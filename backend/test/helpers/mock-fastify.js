/**
 * Mock FastifyInstance with all decorated properties.
 */
import { createMockMongo } from './mock-mongo.js';
import { createMockRedis } from './mock-redis.js';

export function createMockFastify(overrides = {}) {
  const { db } = createMockMongo();
  const redis = createMockRedis();

  const base = {
    log: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    },
    mongo: db,
    redis,
    rateLimiter: { checkApi: vi.fn(), checkLlm: vi.fn() },
    auditLogger: { log: vi.fn() },
    apiRegistry: {
      apis: new Map(),
      getApi: vi.fn(),
      getToolsForUser: vi.fn(() => []),
      _hasAccess: vi.fn(() => true),
      isApiTool: vi.fn(() => false),
    },
    apiExecutor: { execute: vi.fn() },
    apiKeys: {
      create: vi.fn(),
      list: vi.fn(() => []),
      revoke: vi.fn(),
      update: vi.fn(),
    },
    circuitBreaker: { fire: vi.fn(), getStatus: vi.fn(() => ({})), remove: vi.fn() },
    toolEngine: { load: vi.fn(), hasTool: vi.fn(), executeTool: vi.fn() },
    authenticate: vi.fn(),
    requireAdmin: vi.fn(),
  };

  return { ...base, ...overrides };
}
