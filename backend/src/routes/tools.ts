/**
 * Tool management routes — import/list/delete OpenAPI specs.
 * These specs are converted into AI SDK tools at runtime.
 *
 * POST /api/tools/import — import an OpenAPI spec from URL or inline JSON
 * GET  /api/tools        — list all imported specs and their tools
 * GET  /api/tools/:name  — get a specific spec
 * DELETE /api/tools/:name — remove a spec
 */
import type { FastifyInstance } from 'fastify';

export default async function toolsRoutes(fastify: FastifyInstance) {
  const engine = () => fastify.toolEngine;

  /** Import an OpenAPI spec. */
  fastify.post('/api/tools/import', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    schema: {
      body: {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string', description: 'Unique name for this API spec' },
          spec_url: { type: 'string', description: 'URL to fetch the OpenAPI spec from' },
          spec: { type: 'object', description: 'Inline OpenAPI spec document (alternative to spec_url)' },
          auth: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['none', 'bearer', 'api_key', 'basic'] },
              config: { type: 'object' },
            },
          },
          roles: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    handler: async (request, reply) => {
      const body = request.body as any;

      try {
        const doc = await engine().importSpec({
          name: body.name,
          specUrl: body.spec_url,
          specDoc: body.spec,
          auth: body.auth,
          roles: body.roles,
        });

        return {
          success: true,
          name: doc.name,
          operations: doc.operations.length,
          base_url: doc.base_url,
          tools: doc.operations.map((op) => op.operationId),
        };
      } catch (err: any) {
        fastify.log.error(`[Tools] import failed: ${err.message}`);
        return reply.code(400).send({ error: err.message });
      }
    },
  });

  /** List all imported specs. */
  fastify.get('/api/tools', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    handler: async () => {
      const specs = await engine().list();
      return specs.map((s) => ({
        name: s.name,
        spec_url: s.spec_url,
        operations: s.operations.length,
        base_url: s.base_url,
        status: s.status,
        roles: s.roles,
        imported_at: s.imported_at,
        tools: s.operations.map((op) => ({
          id: op.operationId,
          method: op.method,
          path: op.path,
          summary: op.summary,
        })),
      }));
    },
  });

  /** Get a specific spec. */
  fastify.get('/api/tools/:name', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    handler: async (request, reply) => {
      const { name } = request.params as { name: string };
      const spec = await engine().get(name);
      if (!spec) {
        return reply.code(404).send({ error: `Spec not found: ${name}` });
      }
      return spec;
    },
  });

  /** Remove a spec. */
  fastify.delete('/api/tools/:name', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    handler: async (request, reply) => {
      const { name } = request.params as { name: string };
      const removed = await engine().remove(name);
      if (!removed) {
        return reply.code(404).send({ error: `Spec not found: ${name}` });
      }
      return { success: true, name };
    },
  });
}
