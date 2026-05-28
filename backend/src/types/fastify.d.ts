/**
 * Fastify module augmentation — declares plugin-injected properties
 * so TypeScript knows about fastify.mongo, fastify.rateLimiter, etc.
 */
import type { FastifyInstance } from 'fastify';
import type { Db, Collection } from 'mongodb';
import type TokenStatsService from '../services/token-stats.js';
import type RateLimiterService from '../services/rate-limiter.js';
import type AuditLoggerService from '../services/audit-logger.js';
import type ApiRegistryService from '../services/api-registry.js';
import type ApiExecutorService from '../services/api-executor.js';
import type ApiKeysService from '../services/api-keys.js';
import type SkillsSync from '../services/skills-sync.js';
import type CircuitBreakerManager from '../services/circuit-breaker-manager.js';
import type { ToolEngine } from '../services/tool-engine.js';

declare module 'fastify' {
  interface FastifyInstance {
    mongo: Db & { collection: (name: string) => Collection };
    redis: any;
    rateLimiter: RateLimiterService;
    auditLogger: AuditLoggerService;
    apiRegistry: ApiRegistryService;
    apiExecutor: ApiExecutorService;
    apiKeys: ApiKeysService;
    skillsSync: SkillsSync;
    circuitBreaker: CircuitBreakerManager;
    toolEngine: ToolEngine;
    authenticate: (request: any, reply: any) => Promise<void>;
    requireAdmin: (request: any, reply: any) => Promise<void>;
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    user: {
      id: string;
      roles: string[];
      scopes?: Record<string, any>;
    };
    dlpStatus?: string;
    dlpDetails?: any;
    piiHits?: any;
  }
}
