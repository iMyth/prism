/**
 * Admin routes for Legacy API registration.
 * CRUD operations on the registered_apis collection.
 */

export default async function apiRoutes(fastify) {
  const registry = () => fastify.apiRegistry;

  // ===== List & Get =====

  // GET /api/admin/apis - list all registered APIs
  fastify.get('/api/admin/apis', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    schema: {
      querystring: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['active', 'inactive'] },
          tag: { type: 'string' },
          category: { type: 'string' },
          namespace: { type: 'string' },
        },
      },
    },
    handler: async (request) => {
      return registry().list(request.query);
    },
  });

  // GET /api/admin/apis/:name - get API details
  fastify.get('/api/admin/apis/:name', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    handler: async (request, reply) => {
      const api = await registry().get(request.params.name);
      if (!api) return reply.code(404).send({ error: 'API not found' });
      return api;
    },
  });

  // ===== Create =====

  // POST /api/admin/apis - register a new API
  fastify.post('/api/admin/apis', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    schema: {
      body: {
        type: 'object',
        required: ['name', 'description', 'endpoint'],
        properties: {
          name: { type: 'string', pattern: '^[a-z][a-z0-9_]{1,63}$' },
          namespace: { type: 'string', pattern: '^[a-z][a-z0-9_-]{0,63}$', default: 'default' },
          display_name: { type: 'string', minLength: 1, maxLength: 200 },
          description: { type: 'string', minLength: 1, maxLength: 1000 },
          endpoint: {
            type: 'object',
            required: ['url', 'method'],
            properties: {
              url: { type: 'string' },
              method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] },
              timeout: { type: 'integer', minimum: 1000, maximum: 120000 },
              content_type: { type: 'string', enum: ['application/json', 'multipart/form-data', 'application/x-www-form-urlencoded'] },
            },
          },
          input_schema: {
            type: 'object',
            description: 'Direct JSON Schema for tool parameters (alternative to parameters array)',
          },
          auth: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['none', 'api_key', 'bearer', 'basic', 'custom_header'] },
              config: { type: 'object' },
            },
          },
          parameters: {
            type: 'array',
            items: {
              type: 'object',
              required: ['name', 'in'],
              properties: {
                name: { type: 'string' },
                in: { type: 'string', enum: ['path', 'query', 'body', 'header', 'file'] },
                required: { type: 'boolean' },
                description: { type: 'string' },
                schema: { type: 'object' },
              },
            },
          },
          response: {
            type: 'object',
            properties: {
              content_type: { type: 'string' },
              extract: { type: 'string' },
              error_mapping: { type: 'object' },
            },
          },
          rate_limit: {
            type: 'object',
            properties: {
              requests_per_minute: { type: 'integer', minimum: 0 },
              requests_per_day: { type: 'integer', minimum: 0 },
            },
          },
          circuit_breaker: {
            type: 'object',
            properties: {
              failure_threshold: { type: 'integer', minimum: 1, maximum: 100 },
              recovery_timeout: { type: 'integer', minimum: 5000, maximum: 300000 },
            },
          },
          roles: { type: 'array', items: { type: 'string' } },
          tags: { type: 'array', items: { type: 'string' } },
          category: { type: 'string' },
          status: { type: 'string', enum: ['active', 'inactive'] },
        },
      },
    },
    handler: async (request, reply) => {
      try {
        const doc = await registry().register(request.body, request.user.id);
        return reply.code(201).send({ message: 'API registered', name: doc.name, api: doc });
      } catch (err) {
        fastify.log.error(`API registration failed: ${err.message}`);
        return reply.code(400).send({ error: err.message });
      }
    },
  });

  // ===== Update =====

  // PUT /api/admin/apis/:name - update API definition
  fastify.put('/api/admin/apis/:name', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    schema: {
      body: {
        type: 'object',
        additionalProperties: false,
        properties: {
          display_name: { type: 'string', minLength: 1, maxLength: 200 },
          description: { type: 'string', minLength: 1, maxLength: 1000 },
          endpoint: {
            type: 'object',
            properties: {
              url: { type: 'string' },
              method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] },
              timeout: { type: 'integer', minimum: 1000, maximum: 120000 },
              content_type: { type: 'string', enum: ['application/json', 'multipart/form-data', 'application/x-www-form-urlencoded'] },
            },
          },
          input_schema: {
            type: 'object',
            description: 'Direct JSON Schema for tool parameters (alternative to parameters array)',
          },
          auth: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['none', 'api_key', 'bearer', 'basic', 'custom_header'] },
              config: { type: 'object' },
            },
          },
          parameters: {
            type: 'array',
            items: {
              type: 'object',
              required: ['name', 'in'],
              properties: {
                name: { type: 'string' },
                in: { type: 'string', enum: ['path', 'query', 'body', 'header', 'file'] },
                required: { type: 'boolean' },
                description: { type: 'string' },
                schema: { type: 'object' },
              },
            },
          },
          response: {
            type: 'object',
            properties: {
              content_type: { type: 'string' },
              extract: { type: 'string' },
              error_mapping: { type: 'object' },
            },
          },
          rate_limit: {
            type: 'object',
            properties: {
              requests_per_minute: { type: 'integer', minimum: 0 },
              requests_per_day: { type: 'integer', minimum: 0 },
            },
          },
          circuit_breaker: {
            type: 'object',
            properties: {
              failure_threshold: { type: 'integer', minimum: 1, maximum: 100 },
              recovery_timeout: { type: 'integer', minimum: 5000, maximum: 300000 },
            },
          },
          roles: { type: 'array', items: { type: 'string' } },
          tags: { type: 'array', items: { type: 'string' } },
          category: { type: 'string' },
          status: { type: 'string', enum: ['active', 'inactive'] },
        },
      },
    },
    handler: async (request, reply) => {
      const updated = await registry().update(request.params.name, request.body);
      if (!updated) return reply.code(404).send({ error: 'API not found' });
      return { message: 'API updated', name: updated.name, api: updated };
    },
  });

  // ===== Delete =====

  // DELETE /api/admin/apis/:name - remove API registration
  fastify.delete('/api/admin/apis/:name', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    handler: async (request, reply) => {
      const removed = await registry().remove(request.params.name);
      if (!removed) return reply.code(404).send({ error: 'API not found' });
      return reply.code(204).send();
    },
  });

  // ===== Test =====

  // POST /api/admin/apis/:name/test - dry-run test execution
  fastify.post('/api/admin/apis/:name/test', {
    preHandler: [fastify.authenticate, fastify.requireAdmin],
    schema: {
      body: {
        type: 'object',
        properties: {
          arguments: { type: 'object' },
        },
      },
    },
    handler: async (request, reply) => {
      const args = request.body?.arguments || {};
      const apiName = request.params.name;

      // Check API exists
      const api = await registry().get(apiName);
      if (!api) return reply.code(404).send({ error: 'API not found' });

      try {
        const result = await fastify.apiExecutor.execute(apiName, args, request.user);
        return { success: true, result };
      } catch (err) {
        return reply.code(502).send({
          success: false,
          error: err.message,
        });
      }
    },
  });
}
