import DLPInterceptor from '../middleware/dlp-interceptor.js';
import TokenStatsService from '../services/token-stats.js';

export default async function chatRoutes(fastify) {
  const dlp = new DLPInterceptor(fastify);
  const tokenStats = new TokenStatsService(fastify);

  const upstream = process.env.MODEL_UPSTREAM || 'https://dashscope.aliyuncs.com/compatible-mode/v1';
  const upstreamKey = process.env.MODEL_API_KEY;

  // TODO: 临时测试接口，上线前删除
  fastify.post('/test/chat', {
    handler: async (request, reply) => {
      if (!upstreamKey) {
        return reply.code(500).send({ error: 'MODEL_API_KEY not configured' });
      }

      const body = request.body ?? {};
      const payload = {
        model: body.model ?? 'qwen-turbo',
        messages: body.messages ?? [{ role: 'user', content: 'hello, say hi in one word' }],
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
        return reply.code(upstreamRes.status).send(data);
      } catch (err) {
        fastify.log.error('Test proxy error:', err);
        return reply.code(502).send({ error: 'Upstream model unavailable', detail: err.message });
      }
    },
  });

  fastify.post('/v1/chat/completions', {
    preHandler: [fastify.authenticate, dlp.check.bind(dlp)],
    handler: async (request, reply) => {
      const model = request.body?.model ?? 'unknown';
      const userId = request.user?.id ?? 'anonymous';
      const isStream = request.body?.stream === true;

      try {
        const upstreamRes = await fetch(`${upstream}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${upstreamKey}`,
          },
          body: JSON.stringify(request.body),
        });

        // Record token usage (non-streaming only; streaming usage comes in last chunk)
        if (!isStream) {
          const data = await upstreamRes.json();
          if (data?.usage) {
            tokenStats.record(userId, model, data.usage.prompt_tokens, data.usage.completion_tokens)
              .catch((err) => fastify.log.error('Token stats error:', err));
          }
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
        const reader = upstreamRes.body.getReader();
        const decoder = new TextDecoder();

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          usageBuffer += chunk;
          reply.raw.socket.write(value);

          // Check last SSE event for usage
          const lines = usageBuffer.split('\n');
          const lastLines = lines.slice(-20); // check trailing events
          for (const line of lastLines) {
            if (line.startsWith('data: ') && !line.includes('[DONE]')) {
              try {
                const event = JSON.parse(line.slice(6));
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

        reply.raw.socket.end();
        return reply;
      } catch (err) {
        fastify.log.error('Proxy error:', err);
        return reply.code(502).send({ error: 'Upstream model unavailable' });
      }
    },
  });
}
