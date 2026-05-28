/**
 * Chat completions route — powered by Vercel AI SDK.
 *
 * Replaces the raw fetch-based proxy with streamText / generateText,
 * giving us tool-calling, middleware hooks, and standardized streaming.
 *
 * External contract: 100% OpenAI /v1/chat/completions compatible.
 */
import { randomUUID } from 'crypto';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { streamText, generateText, stepCountIs, type ToolSet } from 'ai';
import { z } from 'zod';
import { createDashScope } from '../providers/dashscope.js';
import { createKeyPoolFromEnv } from '../providers/key-pool.js';
import DLPInterceptor, { DLP_BLOCK_MARKER } from '../middleware/dlp-interceptor.js';
import TokenStatsService from '../services/token-stats.js';
import PiiMasker from '../middleware/pii-masker.js';
import type { ServerResponse } from 'http';

// ── Helpers ────────────────────────────────────────────────────────

/**
 * Convert legacy YAML-registered tools (from apiRegistry) into AI SDK
 * ToolSet format so the LLM can auto-invoke them via tool calling.
 *
 * Execution delegates to apiExecutor.execute() — same pipeline used by
 * the MCP JSON-RPC route (auth, rate-limit, circuit-breaker, audit).
 */
function legacyToolsToToolSet(
  fastify: FastifyInstance,
  userScopes: string[],
  userRoles: string[],
): ToolSet {
  const registry = fastify.apiRegistry;
  const executor = fastify.apiExecutor;
  if (!registry || !executor) return {};

  const result: Record<string, any> = {};
  const hasAll = userScopes.includes('*');

  for (const [name, api] of registry.apis) {
    // Scope check: user must have '*' or the specific tool name
    if (!hasAll && !userScopes.includes(name)) continue;

    const def = api as any;

    // Convert input_schema (JSON Schema) to Zod
    let zodSchema: z.ZodType<any>;
    try {
      zodSchema = z.fromJSONSchema(def.input_schema || { type: 'object', properties: {} });
    } catch {
      // Fallback: build a permissive object schema
      zodSchema = z.record(z.string(), z.any());
    }

    result[name] = {
      description: def.description || `Legacy tool: ${name}`,
      parameters: zodSchema,
      execute: async (args: any) => {
        // Delegate to apiExecutor — same pipeline as MCP route
        // (auth, rate-limit, circuit-breaker, audit)
        return executor.execute(name, args, {
          id: 'system',
          roles: userRoles,
          scopes: { apis: userScopes },
        });
      },
    };
  }

  return result as ToolSet;
}

/**
 * Clean chat history: remove DLP-blocked user messages + paired warnings
 * to prevent sensitive content from leaking to upstream models.
 */
function sanitizeMessages(messages: any[]): any[] {
  if (!Array.isArray(messages) || messages.length === 0) return messages;

  const blocked = new Set<number>();
  for (let i = 0; i < messages.length - 1; i++) {
    if (
      messages[i].role === 'user' &&
      messages[i + 1].role === 'assistant' &&
      messages[i + 1].content?.includes(DLP_BLOCK_MARKER)
    ) {
      blocked.add(i);
      blocked.add(i + 1);
    }
  }
  return blocked.size ? messages.filter((_: any, i: number) => !blocked.has(i)) : messages;
}

/**
 * Save chat session to MongoDB (fire-and-forget, non-blocking).
 */
function saveChatSession(
  fastify: FastifyInstance,
  { sessionId, user, model, messages }: { sessionId: string; user: string; model: string; messages: any[] },
) {
  const col = fastify.mongo.collection('chat_history');
  const title = messages.find((m: any) => m.role === 'user')?.content?.slice(0, 50) || 'Untitled';
  const now = new Date();

  col
    .updateOne(
      { session_id: sessionId },
      {
        $set: { model, messages, message_count: messages.length, updated_at: now },
        $setOnInsert: { user, title, created_at: now },
      },
      { upsert: true },
    )
    .catch((err: Error) => fastify.log.error(`[ChatHistory] save failed: ${err.message}`));
}

// ── OpenAI-compatible response builders ────────────────────────────

function buildNonStreamingResponse(params: {
  id: string;
  model: string;
  text: string;
  usage: { inputTokens: number; outputTokens: number };
}) {
  return {
    id: params.id,
    object: 'chat.completion' as const,
    created: Math.floor(Date.now() / 1000),
    model: params.model,
    choices: [
      {
        index: 0,
        message: { role: 'assistant', content: params.text },
        finish_reason: 'stop',
      },
    ],
    usage: {
      prompt_tokens: params.usage.inputTokens ?? 0,
      completion_tokens: params.usage.outputTokens ?? 0,
      total_tokens: (params.usage.inputTokens ?? 0) + (params.usage.outputTokens ?? 0),
    },
  };
}

function writeSSEChunk(raw: ServerResponse, id: string, model: string, chunk: string) {
  const data = JSON.stringify({
    id,
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{ index: 0, delta: { content: chunk }, finish_reason: null }],
  });
  raw.write(`data: ${data}\n\n`);
}

function writeSSEFinish(raw: ServerResponse, id: string, model: string, usage?: { inputTokens: number; outputTokens: number }) {
  const finishData: any = {
    id,
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
  };
  if (usage) {
    finishData.usage = {
      prompt_tokens: usage.inputTokens ?? 0,
      completion_tokens: usage.outputTokens ?? 0,
      total_tokens: (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0),
    };
  }
  raw.write(`data: ${JSON.stringify(finishData)}\n\n`);
  raw.write('data: [DONE]\n\n');
}

// ── Route ──────────────────────────────────────────────────────────

export default async function chatRoutes(fastify: FastifyInstance) {
  const dlp = new DLPInterceptor(fastify);
  const tokenStats = new TokenStatsService(fastify);
  const piiMasker = new PiiMasker(fastify);

  let keyPool: ReturnType<typeof createKeyPoolFromEnv>;
  try {
    keyPool = createKeyPoolFromEnv();
  } catch {
    // Will be caught at request time
    keyPool = null as any;
  }

  // LLM global rate limits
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

      // Acquire key from pool and create DashScope provider
      const apiKey = keyPool.acquire();
      if (!apiKey) {
        return reply.code(503).send({ error: 'All upstream API keys are temporarily unavailable' });
      }

      const dashscope = createDashScope({ apiKey });
      const aiModel = dashscope(modelName);

      // Build tools from OpenAPI specs + legacy YAML registry, filtered by user scope
      const userScopes = request.user?.scopes?.apis || ['*'];
      const userRoles = request.user?.roles || ['user'];
      const openApiTools = fastify.toolEngine?.toAISdkTools(userScopes) || {};
      const legacyTools = legacyToolsToToolSet(fastify, userScopes, userRoles);
      const tools = { ...openApiTools, ...legacyTools } as ToolSet;
      const hasTools = Object.keys(tools).length > 0;

      // Debug: log tool names being sent to LLM
      if (hasTools) {
        fastify.log.info(`[Chat] Tools available: ${Object.keys(tools).join(', ')}`);
      }

      try {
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

        // Mark key as dead on rate-limit or auth errors (retriable key issues)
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

// ── Streaming handler ──────────────────────────────────────────────

async function handleStream(params: {
  fastify: FastifyInstance;
  reply: FastifyReply;
  aiModel: any;
  sanitizedMessages: any[];
  body: any;
  completionId: string;
  model: string;
  userId: string;
  sessionId: string;
  start: number;
  tokenStats: TokenStatsService;
  keyPool: ReturnType<typeof createKeyPoolFromEnv>;
  apiKey: string;
  tools?: ToolSet;
}) {
  const { fastify, reply, aiModel, sanitizedMessages, body, completionId, model, userId, sessionId, start, tokenStats, keyPool, apiKey, tools } = params;

  const result = streamText({
    model: aiModel,
    messages: sanitizedMessages,
    tools,
    stopWhen: stepCountIs(5),
    temperature: body.temperature,
    topP: body.top_p,
    maxOutputTokens: body.max_tokens,
    experimental_telemetry: {
      isEnabled: process.env.ENABLE_LANGFUSE === 'true',
      metadata: { userId, sessionId },
    },
    onFinish: async ({ usage }) => {
      tokenStats
        .record(userId, model, usage.inputTokens ?? 0, usage.outputTokens ?? 0)
        .catch((err: Error) => fastify.log.error(`Token stats error (stream): ${err.message}`));
    },
  });

  // Hijack the reply to write raw SSE
  reply.hijack();
  const raw = reply.raw;
  raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
  });

  let assistantContent = '';

  try {
    for await (const chunk of result.textStream) {
      assistantContent += chunk;
      writeSSEChunk(raw, completionId, model, chunk);
    }

    // Get final usage
    const usage = await result.usage;
    writeSSEFinish(raw, completionId, model, {
      inputTokens: usage.inputTokens ?? 0,
      outputTokens: usage.outputTokens ?? 0,
    });

    // Report key health on successful completion
    keyPool.reportSuccess(apiKey);

    // Save chat history (fire-and-forget)
    saveChatSession(fastify, {
      sessionId,
      user: userId,
      model,
      messages: [...sanitizedMessages, { role: 'assistant', content: assistantContent }],
    });

    // Audit log
    const latency = Date.now() - start;
    const lastUserMsg = sanitizedMessages.filter((m: any) => m.role === 'user').pop();
    fastify.auditLogger?.log({
      user: userId,
      action: 'llm_call',
      model,
      requestSummary: (lastUserMsg?.content || '').slice(0, 500),
      responseStatus: 200,
      latencyMs: latency,
      piiMasked: (params as any).piiHits,
    });
  } catch (err: any) {
    fastify.log.error(`Stream error: ${err.message}`);
    // Write error as SSE event before closing
    const errorData = JSON.stringify({ error: err.message });
    raw.write(`data: ${errorData}\n\n`);
    raw.write('data: [DONE]\n\n');
  }

  raw.end();
  return reply;
}

// ── Non-streaming handler ──────────────────────────────────────────

async function handleNonStream(params: {
  fastify: FastifyInstance;
  reply: FastifyReply;
  aiModel: any;
  sanitizedMessages: any[];
  body: any;
  completionId: string;
  model: string;
  userId: string;
  sessionId: string;
  start: number;
  tokenStats: TokenStatsService;
  keyPool: ReturnType<typeof createKeyPoolFromEnv>;
  apiKey: string;
  tools?: ToolSet;
}) {
  const { fastify, reply, aiModel, sanitizedMessages, body, completionId, model, userId, sessionId, start, tokenStats, keyPool, apiKey, tools } = params;

  // AI SDK v6 handles multi-step tool calling natively via stopWhen.
  // Default is stepCountIs(1) — single turn. We allow up to 5 rounds.
  const result = await generateText({
    model: aiModel,
    messages: sanitizedMessages,
    tools,
    stopWhen: stepCountIs(5),
    temperature: body.temperature,
    topP: body.top_p,
    maxOutputTokens: body.max_tokens,
    experimental_telemetry: {
      isEnabled: process.env.ENABLE_LANGFUSE === 'true',
      metadata: { userId, sessionId },
    },
  });

  // Log intermediate tool calls for observability
  const allSteps = result.steps;
  for (const step of allSteps) {
    for (const tc of step.toolCalls || []) {
      fastify.log.info(`[Chat] tool call: ${tc.toolName}(${JSON.stringify((tc as any).input).slice(0, 200)})`);
    }
  }

  const response = buildNonStreamingResponse({
    id: completionId,
    model,
    text: result.text,
    usage: {
      inputTokens: result.usage.inputTokens ?? 0,
      outputTokens: result.usage.outputTokens ?? 0,
    },
  });

  // Record token usage (non-blocking)
  tokenStats
    .record(userId, model, result.usage.inputTokens ?? 0, result.usage.outputTokens ?? 0)
    .catch((err: Error) => fastify.log.error(`Token stats error: ${err.message}`));

  // Report key health on successful completion
  keyPool.reportSuccess(apiKey);

  // Save chat history
  saveChatSession(fastify, {
    sessionId,
    user: userId,
    model,
    messages: [...sanitizedMessages, { role: 'assistant', content: result.text }],
  });

  // Audit log
  const latency = Date.now() - start;
  const lastUserMsg = sanitizedMessages.filter((m: any) => m.role === 'user').pop();
  fastify.auditLogger?.log({
    user: userId,
    action: 'llm_call',
    model,
    requestSummary: (lastUserMsg?.content || '').slice(0, 500),
    responseStatus: 200,
    latencyMs: latency,
    piiMasked: (params as any).piiHits,
  });

  return reply.send(response);
}
