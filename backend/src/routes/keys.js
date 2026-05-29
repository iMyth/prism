/**
 * Admin routes for API key management.
 * Create, list, and revoke scoped API keys.
 */

export default async function keyRoutes(fastify) {
  // POST /api/keys — create a new scoped API key
  fastify.post('/api/keys', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    schema: {
      body: {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 200 },
          scopes: {
            type: 'object',
            properties: {
              apis: { type: 'array', items: { type: 'string' } },
              llm_proxy: { type: 'boolean' },
              admin: { type: 'boolean' },
            },
          },
          expiresInDays: { type: 'integer', minimum: 0, maximum: 3650 },
          default_tools: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    handler: async (request) => {
      const { name, scopes, expiresInDays, default_tools } = request.body;
      const result = await fastify.apiKeys.create({
        name,
        scopes,
        expiresInDays: expiresInDays || null,
        createdBy: request.user.id,
        defaultTools: default_tools,
      });

      return {
        message: 'API key created',
        key: result.key, // shown only once
        doc: result.doc,
      };
    },
  });

  // GET /api/keys — list all API keys (metadata only)
  fastify.get('/api/keys', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    handler: async () => {
      const keys = await fastify.apiKeys.list();
      return keys.map((k) => ({
        ...k,
        _id: k._id.toString(),
      }));
    },
  });

  // PATCH /api/keys/:id — update API key name or default_tools
  fastify.patch('/api/keys/:id', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    schema: {
      body: {
        type: 'object',
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 200 },
          default_tools: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    handler: async (request, reply) => {
      const result = await fastify.apiKeys.update(request.params.id, {
        name: request.body.name,
        defaultTools: request.body.default_tools,
      });
      if (!result) {
        return reply.code(404).send({ error: 'API key not found' });
      }
      return { message: 'API key updated', ...result };
    },
  });

  // DELETE /api/keys/:id — revoke an API key
  fastify.delete('/api/keys/:id', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    handler: async (request, reply) => {
      const result = await fastify.apiKeys.revoke(request.params.id, request.user.id);
      if (!result) {
        return reply.code(404).send({ error: 'API key not found' });
      }
      return { message: 'API key revoked', ...result };
    },
  });
}
