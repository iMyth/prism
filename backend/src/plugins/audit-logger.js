import fp from 'fastify-plugin';
import AuditLoggerService from '../services/audit-logger.js';

export default fp(async (fastify) => {
  const auditLogger = new AuditLoggerService(fastify);

  fastify.decorate('auditLogger', auditLogger);

  fastify.addHook('onReady', async () => {
    await auditLogger.init();
  });
});
