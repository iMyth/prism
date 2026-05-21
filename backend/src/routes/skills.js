export default async function skillsRoutes(fastify) {
  // GET /api/skills - list enabled skills
  fastify.get('/api/skills', async (request, reply) => {
    const skills = await fastify.mongo
      .collection('skills')
      .find({ status: 'online' })
      .toArray();
    return skills;
  });

  // POST /api/admin/skills - register new MCP Server
  fastify.post('/api/admin/skills', {
    preHandler: [fastify.authenticate],
    schema: {
      body: {
        type: 'object',
        required: ['name', 'url'],
        properties: {
          name: { type: 'string' },
          url: { type: 'string', format: 'uri' },
          roles: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    handler: async (request, reply) => {
      const { name, url, roles } = request.body;

      // Probe connectivity
      let status = 'offline';
      try {
        const probe = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(3000) });
        if (probe.ok) status = 'online';
      } catch {
        fastify.log.warn(`Skill probe failed for ${name} at ${url}`);
      }

      const doc = {
        name,
        url,
        status,
        roles: roles ?? ['developer'],
        last_probed: new Date(),
        created_at: new Date(),
      };

      const result = await fastify.mongo.collection('skills').insertOne(doc);
      return reply.code(201).send({ id: result.insertedId, ...doc });
    },
  });

  // PUT /api/admin/skills/:id - update skill
  fastify.put('/api/admin/skills/:id', {
    preHandler: [fastify.authenticate],
    handler: async (request, reply) => {
      const { id } = request.params;
      const { status, roles } = request.body;

      const result = await fastify.mongo
        .collection('skills')
        .findOneAndUpdate(
          { _id: new (await import('mongodb')).ObjectId(id) },
          { $set: { status, roles, last_probed: new Date() } },
          { returnDocument: 'after' },
        );

      if (!result) return reply.code(404).send({ error: 'Skill not found' });
      return result;
    },
  });

  // DELETE /api/admin/skills/:id
  fastify.delete('/api/admin/skills/:id', {
    preHandler: [fastify.authenticate],
    handler: async (request, reply) => {
      const { id } = request.params;
      const result = await fastify.mongo
        .collection('skills')
        .deleteOne({ _id: new (await import('mongodb')).ObjectId(id) });

      if (result.deletedCount === 0) {
        return reply.code(404).send({ error: 'Skill not found' });
      }
      return reply.code(204).send();
    },
  });
}
