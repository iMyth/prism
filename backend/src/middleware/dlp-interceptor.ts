/**
 * DLP Interceptor — two-tiered security gate for inbound prompts.
 *
 * Pipeline: Tier 1 (regex, <1ms) → Tier 2 (DashScope LLM semantic, ~500ms)
 *
 * Configurable via env:
 *   ENABLE_DLP       — master switch ("true" to enable)
 *   DLP_MODE         — "tier1" | "tier2" | "both" (default: "both")
 *   DLP_FAIL_MODE    — "open" | "closed" — behavior when Tier 2 is unavailable
 *   DLP_TIER2_ENDPOINT — DashScope endpoint (default: https://dashscope.aliyuncs.com/compatible-mode/v1)
 *   DLP_TIER2_MODEL    — model name (default: qwen-turbo)
 */
import CircuitBreaker from 'opossum';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { DlpTier1 } from './dlp-tier1.js';
import { DlpTier2 } from './dlp-tier2.js';

const DLP_TIMEOUT = 15000; // Increased for DashScope API latency

// Invisible zero-width character marker for DLP-blocked responses
export const DLP_BLOCK_MARKER = '​‌​';

type DlpMode = 'tier1' | 'tier2' | 'both';

export default class DLPInterceptor {
  private tier1: DlpTier1;
  private tier2: DlpTier2 | null = null;
  private mode: DlpMode;
  private breaker: InstanceType<typeof CircuitBreaker>;
  private fastify: FastifyInstance;

  constructor(fastify: FastifyInstance) {
    this.fastify = fastify;
    this.tier1 = new DlpTier1();
    this.mode = (process.env.DLP_MODE || 'both') as DlpMode;

    // Initialize Tier 2 only when needed
    if (this.mode === 'tier2' || this.mode === 'both') {
      try {
        this.tier2 = new DlpTier2();
      } catch (err: any) {
        fastify.log.warn(`[DLP] Tier 2 init failed: ${err.message}`);
      }
    }

    this.breaker = new CircuitBreaker(this._dlpCheck.bind(this), {
      timeout: DLP_TIMEOUT,
      errorThresholdPercentage: 50,
      resetTimeout: 30000,
    });

    this.breaker.on('open', () => fastify.log.warn('DLP circuit breaker OPEN — blocking requests'));
    this.breaker.on('halfOpen', () => fastify.log.info('DLP circuit breaker HALF-OPEN — testing'));
    this.breaker.on('close', () => fastify.log.info('DLP circuit breaker CLOSED — healthy'));
  }

  async check(request: FastifyRequest, reply: FastifyReply) {
    if (process.env.ENABLE_DLP !== 'true') {
      return;
    }

    const messages = (request.body as any)?.messages ?? [];
    // Only check the last user message
    const lastUserMsg = messages.slice().reverse().find((m: any) => m.role === 'user');
    const input: string = lastUserMsg?.content ?? '';

    try {
      const result = await this.breaker.fire(input);
      this.fastify.log.info(
        `[DLP] check result: safe=${result.safe}, mode=${this.mode}, reason=${result.reason || 'none'}`,
      );

      request.dlpStatus = result.safe ? 'allowed' : 'blocked';
      request.dlpDetails = result;

      await this.log(request, result.safe ? 'allowed' : 'blocked');

      if (!result.safe) {
        return this._sendDlpBlocked(reply, request, result.reason);
      }
    } catch (err: any) {
      this.fastify.log.error(`[DLP] check failed: ${err?.message || JSON.stringify(err)}`);
      return this._sendDlpBlocked(reply, request, 'DLP 服务暂时不可用，为安全起见已拦截此请求');
    }
  }

  /**
   * Internal DLP pipeline: Tier 1 → Tier 2.
   */
  private async _dlpCheck(userContent: string): Promise<{ safe: boolean; reason?: string }> {
    // Tier 1: Regex scan (<1ms)
    if (this.mode === 'tier1' || this.mode === 'both') {
      const t1Result = this.tier1.scan(userContent);
      if (t1Result.blocked) {
        const hitNames = t1Result.hits.map((h) => `${h.rule}(${h.severity})`).join(', ');
        return {
          safe: false,
          reason: `正则匹配到敏感模式: ${hitNames}`,
        };
      }
    }

    // Tier 2: Semantic LLM probe
    if (this.mode === 'tier2' || this.mode === 'both') {
      if (!this.tier2) {
        const failMode = process.env.DLP_FAIL_MODE || 'open';
        if (failMode === 'closed') {
          return { safe: false, reason: 'Tier 2 未初始化且 fail mode 为 closed' };
        }
        return { safe: true, reason: 'Tier 2 未初始化，已放行' };
      }

      const t2Result = await this.tier2.analyze(userContent);
      return {
        safe: t2Result.safe,
        reason: t2Result.reason,
      };
    }

    return { safe: true };
  }

  /**
   * Send a DLP-blocked response in chat completion format.
   */
  private _sendDlpBlocked(reply: FastifyReply, request: FastifyRequest, reason?: string) {
    const msg = `${DLP_BLOCK_MARKER}⚠️ 您的消息可能包含敏感信息，已被安全策略拦截。\n\n原因: ${reason}\n\n如需帮助，请联系管理员。`;
    const model = (request.body as any)?.model ?? 'unknown';
    const id = `chatcmpl-dlp-${Date.now()}`;
    const created = Math.floor(Date.now() / 1000);

    if ((request.body as any)?.stream) {
      reply.hijack();
      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      });
      const data = JSON.stringify({
        id,
        object: 'chat.completion.chunk',
        created,
        model,
        choices: [{ index: 0, delta: { role: 'assistant', content: msg }, finish_reason: null }],
      });
      const done = JSON.stringify({
        id,
        object: 'chat.completion.chunk',
        created,
        model,
        choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
      });
      reply.raw.write(`data: ${data}\n\n`);
      reply.raw.write(`data: ${done}\n\n`);
      reply.raw.write('data: [DONE]\n\n');
      reply.raw.end();
      return reply;
    }

    return reply.send({
      id,
      object: 'chat.completion',
      created,
      model,
      choices: [{
        index: 0,
        message: { role: 'assistant', content: msg },
        finish_reason: 'stop',
      }],
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    });
  }

  async log(request: FastifyRequest, status: string) {
    try {
      await this.fastify.mongo.collection('dlp_audit').insertOne({
        timestamp: new Date(),
        user: request.user?.id ?? 'anonymous',
        model: (request.body as any)?.model ?? 'unknown',
        input_len: JSON.stringify((request.body as any)?.messages).length,
        status: request.dlpStatus ?? 'skipped',
        upstream_status: status,
        mode: this.mode,
      });
    } catch (err: any) {
      this.fastify.log.warn(`[DLP] audit log failed: ${err.message}`);
    }
  }
}
