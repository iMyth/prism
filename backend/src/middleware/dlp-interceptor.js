import CircuitBreaker from 'opossum';

const DLP_TIMEOUT = 8000;

// 不可见的零宽字符标记，用于标识 DLP 拦截的回复
// 渲染时不可见，任何语言版本都携带此标记
export const DLP_BLOCK_MARKER = '​‌​';

const DLP_SYSTEM_PROMPT = `你是一个数据安全审核助手。你的任务是判断用户消息中是否包含敏感信息。

需要拦截的敏感信息类型：
- 财务数据：销售额、利润、营收、成本等具体金额
- 个人信息：身份证号、手机号、银行卡号
- 内部信息：内网 IP、内部系统 URL、员工工号
- 产品编号：包含具体金额的内部编号（如 GH01: $3,554,123）
- 商业机密：未公开的合同、招标信息

判断标准：
- 包含具体金额的销售/财务数据 → 不安全
- 包含完整的个人身份信息 → 不安全
- 包含内部产品编号和对应金额 → 不安全
- 普通技术讨论、一般业务描述 → 安全

你必须且只能返回 JSON 格式，不要任何其他文字：
安全: {"safe": true}
不安全: {"safe": false, "reason": "简要说明原因"}`;

export default class DLPInterceptor {
  constructor(fastify) {
    this.fastify = fastify;
    this.breaker = new CircuitBreaker(this._dlpRequest.bind(this), {
      timeout: DLP_TIMEOUT,
      errorThresholdPercentage: 50,
      resetTimeout: 30000,
    });

    this.breaker.on('open', () => fastify.log.warn('DLP circuit breaker OPEN — blocking requests'));
    this.breaker.on('halfOpen', () => fastify.log.info('DLP circuit breaker HALF-OPEN — testing'));
    this.breaker.on('close', () => fastify.log.info('DLP circuit breaker CLOSED — healthy'));
  }

  async check(request, reply) {
    if (process.env.ENABLE_DLP !== 'true') {
      return;
    }

    const messages = request.body?.messages ?? [];
    // 只检查最后一条用户消息，不检查历史（避免一条敏感后所有追问都被拦截）
    const lastUserMsg = messages.slice().reverse().find((m) => m.role === 'user');
    const input = lastUserMsg?.content ?? '';

    try {
      const result = await this.breaker.fire(input);
      this.fastify.log.info(`[DLP] check result: safe=${result.safe}, reason=${result.reason || 'none'}`);

      request.dlpStatus = result.safe ? 'allowed' : 'blocked';
      request.dlpDetails = result;

      // 记录所有 DLP 检查结果（放行 + 拦截）
      await this.log(request, result.safe ? 'allowed' : 'blocked');

      if (!result.safe) {
        return this._sendDlpBlocked(reply, request, result.reason);
      }
    } catch (err) {
      this.fastify.log.error(`[DLP] check failed: ${err?.message || JSON.stringify(err)}`);
      return this._sendDlpBlocked(reply, request, 'DLP 服务暂时不可用，为安全起见已拦截此请求');
    }
  }

  /**
   * Send a DLP-blocked response in chat completion format so the client
   * displays it as a normal assistant message instead of an error.
   */
  _sendDlpBlocked(reply, request, reason) {
    const msg = `${DLP_BLOCK_MARKER}⚠️ 您的消息可能包含敏感信息，已被安全策略拦截。\n\n原因: ${reason}\n\n如需帮助，请联系管理员。`;
    const model = request.body?.model ?? 'unknown';
    const id = `chatcmpl-dlp-${Date.now()}`;
    const created = Math.floor(Date.now() / 1000);

    if (request.body?.stream) {
      // Streaming: write SSE events directly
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

    // Non-streaming: return standard chat completion JSON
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

  async _dlpRequest(userContent) {
    const upstream = process.env.MODEL_UPSTREAM || 'https://dashscope.aliyuncs.com/compatible-mode/v1';
    const apiKey = process.env.MODEL_API_KEY;

    if (!apiKey) {
      throw new Error('MODEL_API_KEY not configured');
    }

    const response = await fetch(`${upstream}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'qwen-turbo',
        messages: [
          { role: 'system', content: DLP_SYSTEM_PROMPT },
          { role: 'user', content: userContent },
        ],
        temperature: 0,
      }),
    });

    if (!response.ok) {
      throw new Error(`DLP model responded with ${response.status}`);
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || '{}';

    // Parse the JSON response from the model
    try {
      const result = JSON.parse(content);
      return {
        safe: result.safe === true,
        reason: result.reason || (result.safe ? null : '检测到敏感信息'),
      };
    } catch (err) {
      this.fastify.log.warn(`[DLP] Failed to parse model response: ${content.slice(0, 100)}`);
      // If parsing fails, default to safe (fail open)
      return { safe: true, reason: 'DLP 解析失败，已放行' };
    }
  }

  async log(request, status) {
    try {
      await this.fastify.mongo.collection('dlp_audit').insertOne({
        timestamp: new Date(),
        user: request.user?.id ?? 'anonymous',
        model: request.body?.model ?? 'unknown',
        input_len: JSON.stringify(request.body?.messages).length,
        status: request.dlpStatus ?? 'skipped',
        upstream_status: status,
      });
    } catch (err) {
      this.fastify.log.warn(`[DLP] audit log failed: ${err.message}`);
    }
  }
}
