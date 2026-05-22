import SkillsSync from '../services/skills-sync.js';

export default async function skillsRoutes(fastify) {
  const skillsSync = new SkillsSync(fastify);

  // Initialize on startup
  await skillsSync.init();

  // Expose on fastify instance
  fastify.decorate('skillsSync', skillsSync);

  // ===== Public / Read =====

  // GET /api/skills - list all skills (optionally ?status=online)
  fastify.get('/api/skills', async (request, reply) => {
    const { status } = request.query;
    return skillsSync.list(status);
  });

  // GET /api/skills/:name - get specific skill details
  fastify.get('/api/skills/:name', async (request, reply) => {
    const skill = skillsSync.get(request.params.name);
    if (!skill) return reply.code(404).send({ error: 'Skill not found' });
    return skill;
  });

  // ===== Admin =====

  // POST /api/admin/skills - create or update a skill
  fastify.post('/api/admin/skills', {
    preHandler: [fastify.authenticate],
    handler: async (request, reply) => {
      const { name, ...rest } = request.body;
      if (!name) return reply.code(400).send({ error: 'Skill name is required' });

      const skill = await skillsSync.upskill(name, rest);
      return reply.code(201).send(skill);
    },
  });

  // PUT /api/admin/skills/:name - update skill
  fastify.put('/api/admin/skills/:name', {
    preHandler: [fastify.authenticate],
    handler: async (request, reply) => {
      const { name } = request.params;
      const existing = skillsSync.get(name);
      if (!existing) return reply.code(404).send({ error: 'Skill not found' });

      const skill = await skillsSync.upskill(name, { ...existing, ...request.body });
      return skill;
    },
  });

  // DELETE /api/admin/skills/:name
  fastify.delete('/api/admin/skills/:name', {
    preHandler: [fastify.authenticate],
    handler: async (request, reply) => {
      const { name } = request.params;
      const removed = await skillsSync.remove(name);
      if (!removed) return reply.code(404).send({ error: 'Skill not found' });
      return reply.code(204).send();
    },
  });

  // ===== GitLab Sync =====

  // POST /api/admin/skills/sync - sync from GitLab
  fastify.post('/api/admin/skills/sync', {
    preHandler: [fastify.authenticate],
    schema: {
      body: {
        type: 'object',
        properties: {
          project: { type: 'string' },
          branch: { type: 'string' },
          token: { type: 'string' },
        },
      },
    },
    handler: async (request, reply) => {
      const { project, branch, token } = request.body ?? {};
      const projectPath = project || process.env.GITLAB_SKILLS_PROJECT || 'skills/internal-mcp';
      const branchName = branch || 'main';

      try {
        const result = await skillsSync.syncFromGitLab(projectPath, branchName, token);
        return result;
      } catch (err) {
        fastify.log.error(`GitLab sync failed: ${err.message}`);
        return reply.code(502).send({ error: `GitLab sync failed: ${err.message}` });
      }
    },
  });

  // GET /api/admin/skills/index - reload from local filesystem
  fastify.get('/api/admin/skills/reload', {
    preHandler: [fastify.authenticate],
    handler: async (request) => {
      await skillsSync.loadLocal();
      return { reloaded: skillsSync.list().length };
    },
  });
}
