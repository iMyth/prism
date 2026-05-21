export default class AuditLogger {
  constructor(fastify) {
    this.fastify = fastify;
  }

  async log(request, upstreamStatus) {
    const entry = {
      timestamp: new Date(),
      user: request.user?.id ?? 'anonymous',
      model: request.body?.model ?? 'unknown',
      input_len: JSON.stringify(request.body?.messages).length,
      dlp_status: request.dlpStatus ?? 'skipped',
      upstream_status: upstreamStatus,
    };

    await this.fastify.mongo.collection('audit_logs').insertOne(entry);
  }
}
