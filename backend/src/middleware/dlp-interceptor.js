import CircuitBreaker from 'opossum';

const DLP_TIMEOUT = 5000;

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

    const input = request.body?.messages ?? '';

    try {
      const result = await this.breaker.fire(input);
      request.dlpStatus = result.safe ? 'allowed' : 'blocked';
      request.dlpDetails = result;

      if (!result.safe) {
        return reply.code(403).send({
          error: 'Request blocked by DLP policy',
          reason: result.reason,
        });
      }
    } catch (err) {
      this.fastify.log.error('DLP check failed, blocking request:', err.message);
      return reply.code(403).send({ error: 'DLP service unavailable' });
    }
  }

  async _dlpRequest(messages) {
    const dlpEndpoint = process.env.DLP_ENDPOINT || 'http://localhost:8080/check';

    const response = await fetch(dlpEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages }),
    });

    if (!response.ok) {
      throw new Error(`DLP responded with ${response.status}`);
    }

    return response.json();
  }

  async log(request, status) {
    await this.fastify.mongo.collection('dlp_audit').insertOne({
      timestamp: new Date(),
      user: request.user?.id ?? 'anonymous',
      model: request.body?.model ?? 'unknown',
      input_len: JSON.stringify(request.body?.messages).length,
      status: request.dlpStatus ?? 'skipped',
      upstream_status: status,
    });
  }
}
