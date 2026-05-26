import { ObjectId } from 'mongodb';
import DLPInterceptor, { DLP_BLOCK_MARKER } from '../middleware/dlp-interceptor.js';
import TokenStatsService from '../services/token-stats.js';
import PiiMasker from '../middleware/pii-masker.js';

/**
 * 清洗历史消息：移除被 DLP 拦截的用户消息 + DLP 警告回复对，
 * 防止敏感内容通过后续请求泄漏到上游模型。
 * 通过零宽字符标记识别 DLP 回复，与语言/翻译无关。
 */
function sanitizeMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return messages;

  const blocked = new Set();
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
  return blocked.size ? messages.filter((_, i) => !blocked.has(i)) : messages;
}

/**
 * Save chat session to MongoDB (fire-and-forget, non-blocking)
 */
function saveChatSession(fastify, { sessionId, user, model, messages }) {
  const col = fastify.mongo.collection('chat_history');
  const title = messages.find((m) => m.role === 'user')?.content?.slice(0, 50) || 'Untitled';
  const now = new Date();

  col.updateOne(
    { session_id: sessionId },
    {
      $set: { model, messages, message_count: messages.length, updated_at: now },
      $setOnInsert: { user, title, created_at: now },
    },
    { upsert: true },
  ).catch((err) => fastify.log.error(`[ChatHistory] save failed: ${err.message}`));
}

export default async function chatRoutes(fastify) {
  const dlp = new DLPInterceptor(fastify);
  const tokenStats = new TokenStatsService(fastify);
  const piiMasker = new PiiMasker(fastify);

  const upstream = process.env.MODEL_UPSTREAM || 'https://dashscope.aliyuncs.com/compatible-mode/v1';
  const upstreamKey = process.env.MODEL_API_KEY;

  // LLM global rate limits (hardcoded for v1)
  const LLM_RATE_LIMITS = { requests_per_minute: 30, requests_per_day: 1000 };

  /**
   * LLM rate limit preHandler (runs after authenticate).
   */
  async function llmRateLimit(request, reply) {
    if (!fastify.rateLimiter) return;

    const userId = request.user?.id || 'anonymous';
    const result = await fastify.rateLimiter.checkLlm(userId, LLM_RATE_LIMITS);

    if (!result.allowed) {
      const retryAfter = Math.ceil((result.resetAt - Date.now()) / 1000);
      fastify.log.warn(`[LLM] rate limited user ${userId}: ${result.limitType}`);

      // Audit log the rate limit
      fastify.auditLogger?.log({
        user: userId,
        action: 'rate_limited',
        model: request.body?.model || 'unknown',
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

  // TODO: 临时测试接口，上线前删除
  fastify.post('/test/chat', {
    preHandler: [dlp.check.bind(dlp)],
    handler: async (request, reply) => {
      if (!upstreamKey) {
        return reply.code(500).send({ error: 'MODEL_API_KEY not configured' });
      }

      const body = request.body ?? {};
      const sessionId = request.headers['x-session-id'] || new ObjectId().toString();
      const payload = {
        model: body.model ?? 'qwen-turbo',
        messages: sanitizeMessages(body.messages ?? [{ role: 'user', content: 'hello, say hi in one word' }]),
        ...body,
      };

      try {
        const upstreamRes = await fetch(`${upstream}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${upstreamKey}`,
          },
          body: JSON.stringify(payload),
        });

        const data = await upstreamRes.json();
        if (data?.usage) {
          tokenStats.record('admin', payload.model, data.usage.prompt_tokens, data.usage.completion_tokens)
            .catch((err) => fastify.log.error('Test token stats error:', err));
        }
        // Save chat history (fire-and-forget)
        const assistantContent = data.choices?.[0]?.message?.content || '';
        saveChatSession(fastify, {
          sessionId,
          user: 'admin',
          model: payload.model,
          messages: [...payload.messages, { role: 'assistant', content: assistantContent }],
        });
        return reply.code(upstreamRes.status).send(data);
      } catch (err) {
        fastify.log.error('Test proxy error:', err);
        return reply.code(502).send({ error: 'Upstream model unavailable', detail: err.message });
      }
    },
  });

  fastify.post('/v1/chat/completions', {
    preHandler: [fastify.authenticate, llmRateLimit, dlp.check.bind(dlp), piiMasker.mask.bind(piiMasker)],
    handler: async (request, reply) => {
      // Scope check: does this API key have LLM proxy access?
      if (request.user.scopes?.llm_proxy === false) {
        return reply.code(403).send({
          error: {
            message: 'This API key does not have permission to use the LLM proxy',
            type: 'scope_denied',
          },
        });
      }

      const model = request.body?.model ?? 'unknown';
      const userId = request.user?.id ?? 'anonymous';
      const isStream = request.body?.stream === true;
      const sessionId = request.headers['x-session-id'] || new ObjectId().toString();
      const start = Date.now();

      // 清洗历史消息，移除 DLP 拦截对，防止敏感内容泄漏到上游
      const sanitizedBody = {
        ...request.body,
        messages: sanitizeMessages(request.body?.messages ?? []),
      };

      try {
        const upstreamRes = await fetch(`${upstream}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${upstreamKey}`,
          },
          body: JSON.stringify(sanitizedBody),
        });

        // Record token usage (non-streaming only; streaming usage comes in last chunk)
        if (!isStream) {
          const data = await upstreamRes.json();
          if (data?.usage) {
            tokenStats.record(userId, model, data.usage.prompt_tokens, data.usage.completion_tokens)
              .catch((err) => fastify.log.error('Token stats error:', err));
          }
          // Save chat history (fire-and-forget)
          const assistantContent = data.choices?.[0]?.message?.content || '';
          saveChatSession(fastify, {
            sessionId,
            user: userId,
            model,
            messages: [...sanitizedBody.messages, { role: 'assistant', content: assistantContent }],
          });

          // Audit log
          const latency = Date.now() - start;
          const lastUserMsg = sanitizedBody.messages?.filter(m => m.role === 'user').pop();
          fastify.auditLogger?.log({
            user: userId, action: 'llm_call', model,
            requestSummary: (lastUserMsg?.content || '').slice(0, 500),
            responseStatus: upstreamRes.status, latencyMs: latency,
            error: upstreamRes.status >= 400 ? `Upstream returned ${upstreamRes.status}` : null,
            piiMasked: request.piiHits,
          });

          return reply.code(upstreamRes.status).send(data);
        }

        // Streaming: forward SSE and extract usage from final chunk
        reply.raw.socket.setTimeout(0);
        reply.raw.socket.setNoDelay(true);
        reply.raw.socket.write(
          `HTTP/1.1 ${upstreamRes.status} ${upstreamRes.statusText}\r\n` +
          `Content-Type: text/event-stream\r\n\r\n`,
        );

        let usageBuffer = '';
        let assistantContent = '';
        const reader = upstreamRes.body.getReader();
        const decoder = new TextDecoder();

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          usageBuffer += chunk;
          reply.raw.socket.write(value);

          // Parse SSE events to accumulate assistant content and extract usage
          const lines = chunk.split('\n');
          for (const line of lines) {
            if (line.startsWith('data: ') && !line.includes('[DONE]')) {
              try {
                const event = JSON.parse(line.slice(6));
                // Accumulate assistant content
                const delta = event.choices?.[0]?.delta?.content ?? '';
                assistantContent += delta;
                // Extract usage from final chunk
                if (event?.usage) {
                  tokenStats.record(userId, model, event.usage.prompt_tokens, event.usage.completion_tokens)
                    .catch((err) => fastify.log.error('Token stats error (stream):', err));
                }
              } catch {
                // not JSON, skip
              }
            }
          }
          // Trim buffer to avoid memory growth
          if (usageBuffer.length > 8192) {
            usageBuffer = usageBuffer.slice(-4096);
          }
        }

        // Save chat history (fire-and-forget)
        saveChatSession(fastify, {
          sessionId,
          user: userId,
          model,
          messages: [...sanitizedBody.messages, { role: 'assistant', content: assistantContent }],
        });

        // Audit log (streaming)
        const streamLatency = Date.now() - start;
        const lastUserMsgStream = sanitizedBody.messages?.filter(m => m.role === 'user').pop();
        fastify.auditLogger?.log({
          user: userId, action: 'llm_call', model,
          requestSummary: (lastUserMsgStream?.content || '').slice(0, 500),
          responseStatus: upstreamRes.status, latencyMs: streamLatency,
          piiMasked: request.piiHits,
        });

        reply.raw.socket.end();
        return reply;
      } catch (err) {
        fastify.log.error('Proxy error:', err);

        // Audit log (error)
        const errorLatency = Date.now() - start;
        fastify.auditLogger?.log({
          user: userId, action: 'llm_call', model,
          responseStatus: 502, latencyMs: errorLatency,
          error: err.message,
        });

        return reply.code(502).send({ error: 'Upstream model unavailable' });
      }
    },
  });
}
