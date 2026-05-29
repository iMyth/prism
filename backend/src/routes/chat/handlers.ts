import { streamText, generateText, stepCountIs, type ToolSet } from 'ai';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ServerResponse } from 'http';
import { createKeyPoolFromEnv } from '../../providers/key-pool.js';
import TokenStatsService from '../../services/token-stats.js';
import { saveChatSession } from './helpers.js';
import { writeSSEChunk, writeSSEFinish, buildNonStreamingResponse } from './sse-writers.js';

export interface HandlerParams {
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
}

/**
 * OpenAI-compatible streaming handler.
 * Emits text/event-stream with chat.completion.chunk format.
 */
export async function handleStream(params: HandlerParams) {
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

  reply.hijack();
  const raw: ServerResponse = reply.raw;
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

    const usage = await result.usage;
    writeSSEFinish(raw, completionId, model, {
      inputTokens: usage.inputTokens ?? 0,
      outputTokens: usage.outputTokens ?? 0,
    });

    keyPool.reportSuccess(apiKey);

    saveChatSession(fastify, {
      sessionId,
      user: userId,
      model,
      messages: [...sanitizedMessages, { role: 'assistant', content: assistantContent }],
    });

    const latency = Date.now() - start;
    const lastUserMsg = sanitizedMessages.filter((m: any) => m.role === 'user').pop();
    fastify.auditLogger?.log({
      user: userId,
      action: 'llm_call',
      model,
      requestSummary: (lastUserMsg?.content || '').slice(0, 500),
      responseStatus: 200,
      latencyMs: latency,
    });
  } catch (err: any) {
    fastify.log.error(`Stream error: ${err.message}`);
    const errorData = JSON.stringify({ error: err.message });
    raw.write(`data: ${errorData}\n\n`);
    raw.write('data: [DONE]\n\n');
  }

  raw.end();
  return reply;
}

/**
 * Vercel AI SDK UI message stream handler.
 * Supports both gateway tools and client tools.
 */
export async function handleDataStream(params: HandlerParams) {
  const { fastify, reply, aiModel, sanitizedMessages, body, model, userId, sessionId, start, tokenStats, keyPool, apiKey, tools } = params;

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
        .catch((err: Error) => fastify.log.error(`Token stats error (data-stream): ${err.message}`));

      keyPool.reportSuccess(apiKey);

      const finalMessages = [
        ...sanitizedMessages,
        { role: 'assistant', content: await result.text },
      ];
      saveChatSession(fastify, { sessionId, user: userId, model, messages: finalMessages });

      const latency = Date.now() - start;
      const lastUserMsg = sanitizedMessages.filter((m: any) => m.role === 'user').pop();
      fastify.auditLogger?.log({
        user: userId,
        action: 'llm_call',
        model,
        requestSummary: (lastUserMsg?.content || '').slice(0, 500),
        responseStatus: 200,
        latencyMs: latency,
      });
    },
  });

  reply.hijack();
  result.pipeUIMessageStreamToResponse(reply.raw);

  return reply;
}

/**
 * OpenAI-compatible non-streaming handler.
 */
export async function handleNonStream(params: HandlerParams) {
  const { fastify, reply, aiModel, sanitizedMessages, body, completionId, model, userId, sessionId, start, tokenStats, keyPool, apiKey, tools } = params;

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

  for (const step of result.steps) {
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

  tokenStats
    .record(userId, model, result.usage.inputTokens ?? 0, result.usage.outputTokens ?? 0)
    .catch((err: Error) => fastify.log.error(`Token stats error: ${err.message}`));

  keyPool.reportSuccess(apiKey);

  saveChatSession(fastify, {
    sessionId,
    user: userId,
    model,
    messages: [...sanitizedMessages, { role: 'assistant', content: result.text }],
  });

  const latency = Date.now() - start;
  const lastUserMsg = sanitizedMessages.filter((m: any) => m.role === 'user').pop();
  fastify.auditLogger?.log({
    user: userId,
    action: 'llm_call',
    model,
    requestSummary: (lastUserMsg?.content || '').slice(0, 500),
    responseStatus: 200,
    latencyMs: latency,
  });

  return reply.send(response);
}
