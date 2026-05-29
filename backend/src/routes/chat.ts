import { randomUUID } from 'crypto';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { ToolSet } from 'ai';
import { createDashScope } from '../providers/dashscope.js';
import { createKeyPoolFromEnv } from '../providers/key-pool.js';
import DLPInterceptor from '../middleware/dlp-interceptor.js';
import TokenStatsService from '../services/token-stats.js';
import PiiMasker from '../middleware/pii-masker.js';
import { legacyToolsToToolSet, parseClientTools, sanitizeMessages } from './chat/helpers.js';
import { handleStream, handleDataStream, handleNonStream } from './chat/handlers.js';

/**
 * Chat completions route — powered by Vercel AI SDK.
 *
 * Dual protocol:
 *   - OpenAI compatible (default): text + gateway tools only
 *   - Data stream (?stream_protocol=data-stream): full AI SDK protocol with client tools
 *
 * Gateway tools: registered APIs / OpenAPI specs, executed server-side.
 * Client tools: defined by the frontend (useChat), executed client-side.
 *   → Only available via the data stream protocol.
 */
export default async function chatRoutes(fastify: FastifyInstance) {
  const dlp = new DLPInterceptor(fastify);
  const tokenStats = new TokenStatsService(fastify);
  const piiMasker = new PiiMasker(fastify);

  let keyPool: ReturnType<typeof createKeyPoolFromEnv>;
  try {
    keyPool = createKeyPoolFromEnv();
  } catch {
    keyPool = null as any;
  }

  const LLM_RATE_LIMITS = { requests_per_minute: 30, requests_per_day: 1000 };

  async function llmRateLimit(request: FastifyRequest, reply: FastifyReply) {
    if (!fastify.rateLimiter) return;

    const userId = request.user?.id || 'anonymous';
    const result = await fastify.rateLimiter.checkLlm(userId, LLM_RATE_LIMITS);

    if (!result.allowed) {
      const retryAfter = Math.ceil((result.resetAt - Date.now()) / 1000);
      fastify.log.warn(`[LLM] rate limited user ${userId}: ${result.limitType}`);

      fastify.auditLogger?.log({
        user: userId,
        action: 'rate_limited',
        model: (request.body as any)?.model || 'unknown',
        responseStatus: 429,
        latencyMs: 0,
        error: `LLM rate limit exceeded: ${result.limitType}`,
      });

      return reply.code(429).send({
        error: {
          message: `Rate limit exceeded: ${result.limitType}`,
          type: 'rate_limit_exceeded',
          retry_after: retryAfter,
        },
      });
    }
  }

  fastify.post('/v1/chat/completions', {
    preHandler: [
      fastify.authenticate,
      llmRateLimit,
      dlp.check.bind(dlp),
      piiMasker.mask.bind(piiMasker),
    ],
    handler: async (request: FastifyRequest, reply: FastifyReply) => {
      // Scope check
      if (request.user?.scopes?.llm_proxy === false) {
        return reply.code(403).send({
          error: {
            message: 'This API key does not have permission to use the LLM proxy',
            type: 'scope_denied',
          },
        });
      }

      if (!keyPool) {
        return reply.code(500).send({ error: 'No API keys configured' });
      }

      const body = request.body as any;
      const modelName = body.model ?? 'qwen-turbo';
      const userId = request.user?.id ?? 'anonymous';
      const isStream = body.stream === true;
      const sessionId = (request.headers['x-session-id'] as string) || randomUUID();
      const start = Date.now();
      const completionId = `chatcmpl-${randomUUID().replace(/-/g, '').slice(0, 24)}`;

      const sanitizedMessages = sanitizeMessages(body.messages ?? []);

      const apiKey = keyPool.acquire();
      if (!apiKey) {
        return reply.code(503).send({ error: 'All upstream API keys are temporarily unavailable' });
      }

      const dashscope = createDashScope({ apiKey });
      const aiModel = dashscope(modelName);

      // Build gateway tools
      const userScopes = request.user?.scopes?.apis || [];
      const userRoles = request.user?.roles || ['user'];
      const openApiTools = fastify.toolEngine?.toAISdkTools(userScopes) || {};
      const legacyTools = legacyToolsToToolSet(fastify, userScopes, userRoles);
      const availableTools = { ...openApiTools, ...legacyTools } as ToolSet;

      // Resolve gateway_tools: request body > API Key default_tools > [] (no tools)
      let gatewayToolNames: string[] | undefined = body.gateway_tools;
      if (gatewayToolNames === undefined) {
        gatewayToolNames = (request.user as any)?.default_tools;
      }
      if (gatewayToolNames === undefined) {
        gatewayToolNames = [];
      }

      // Apply gateway_tools filter
      let gatewayTools: ToolSet | undefined;
      if (gatewayToolNames.includes('*')) {
        gatewayTools = availableTools;
      } else if (gatewayToolNames.length > 0) {
        gatewayTools = {} as ToolSet;
        for (const name of gatewayToolNames) {
          if (availableTools[name]) {
            (gatewayTools as Record<string, any>)[name] = availableTools[name];
          }
        }
      }

      // Build final tool set based on protocol
      const protocol = (request.query as any)?.stream_protocol || body.stream_protocol;
      const isDataStream = protocol === 'data-stream';

      let tools: ToolSet | undefined;
      if (isDataStream && body.tools && Array.isArray(body.tools)) {
        const clientTools = parseClientTools(body.tools);
        tools = { ...gatewayTools, ...clientTools } as ToolSet;
        const gw = gatewayTools ? Object.keys(gatewayTools) : [];
        const ct = Object.keys(clientTools);
        if (gw.length || ct.length) {
          fastify.log.info(`[Chat] Tools: gateway=[${gw.join(', ')}] client=[${ct.join(', ')}]`);
        }
      } else {
        tools = gatewayTools;
        if (tools && Object.keys(tools).length > 0) {
          fastify.log.info(`[Chat] Gateway tools: ${Object.keys(tools).join(', ')}`);
        }
      }
      const hasTools = !!tools && Object.keys(tools).length > 0;

      // Dispatch to appropriate handler
      try {
        if (isDataStream && isStream) {
          return await handleDataStream({
            fastify, reply, aiModel, sanitizedMessages, body,
            completionId, model: modelName, userId, sessionId, start, tokenStats,
            keyPool, apiKey,
            tools: hasTools ? tools : undefined,
          });
        }

        if (isStream) {
          return await handleStream({
            fastify, reply, aiModel, sanitizedMessages, body,
            completionId, model: modelName, userId, sessionId, start, tokenStats,
            keyPool, apiKey,
            tools: hasTools ? tools : undefined,
          });
        }

        return await handleNonStream({
          fastify, reply, aiModel, sanitizedMessages, body,
          completionId, model: modelName, userId, sessionId, start, tokenStats,
          keyPool, apiKey,
          tools: hasTools ? tools : undefined,
        });
      } catch (err: any) {
        fastify.log.error(`Chat completion error: ${err.message}`);

        if (err.statusCode === 429 || err.statusCode === 401 || err.status === 429 || err.status === 401) {
          keyPool.reportError(apiKey);
          fastify.log.warn(`[KeyPool] key ${apiKey.slice(0, 8)}... marked dead due to ${err.statusCode || err.status}`);
        }

        const errorLatency = Date.now() - start;
        fastify.auditLogger?.log({
          user: userId,
          action: 'llm_call',
          model: modelName,
          responseStatus: 502,
          latencyMs: errorLatency,
          error: err.message,
        });

        return reply.code(502).send({ error: 'Upstream model unavailable' });
      }
    },
  });
}
