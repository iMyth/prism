import { parseYaml } from './yaml-parser.js';

const COLLECTION = 'skills';

const GITLAB_BASE = process.env.GITLAB_URL || 'https://gitlab.twyfordtile.com';
const GITLAB_DEFAULT_GROUP = process.env.GITLAB_SKILLS_GROUP || 'skills';

// ---------------------------------------------------------------------------
// GitLab API Helpers
// ---------------------------------------------------------------------------

async function gitlabApi(urlPath, token) {
  const res = await fetch(`${GITLAB_BASE}${urlPath}`, {
    headers: { 'PRIVATE-TOKEN': token, Accept: 'application/json' },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`GitLab API ${res.status}: ${res.statusText} — ${text.slice(0, 200)}`);
  }
  return res.json();
}

async function fetchGitLabGroupProjects(groupPath, token) {
  const encoded = encodeURIComponent(groupPath);
  const all = [];
  let page = 1;
  while (true) {
    const batch = await gitlabApi(
      `/api/v4/groups/${encoded}/projects?per_page=100&page=${page}&order_by=name&sort=asc`,
      token,
    );
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch);
    if (batch.length < 100) break;
    page++;
  }
  return all;
}

/** Fetch a file from repo root, returns content string or null */
async function fetchRepoFile(projectId, filePath, branch, token) {
  try {
    const data = await gitlabApi(
      `/api/v4/projects/${projectId}/repository/files/${encodeURIComponent(filePath)}?ref=${branch}`,
      token,
    );
    return Buffer.from(data.content, 'base64').toString('utf-8');
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// SkillsSync — MongoDB-backed skill registry (metadata only, no file downloads)
// ---------------------------------------------------------------------------

export default class SkillsSync {
  constructor(fastify) {
    this.fastify = fastify;
    this.skills = new Map(); // in-memory cache
    this.col = null;
  }

  async init() {
    this.col = this.fastify.mongo.collection(COLLECTION);
    await this.col.createIndex({ name: 1 }, { unique: true });
    await this.loadFromDB();
    this.fastify.log.info(`SkillsSync initialized with ${this.skills.size} skills (MongoDB)`);
  }

  async loadFromDB() {
    this.skills.clear();
    const docs = await this.col.find({}).toArray();
    for (const doc of docs) {
      this.skills.set(doc.name, doc);
    }
  }

  get(name) {
    return this.skills.get(name) || null;
  }

  list(status) {
    const all = [...this.skills.values()];
    return status ? all.filter((s) => s.status === status) : all;
  }

  async upskill(name, data) {
    const doc = {
      ...data,
      name,
      source: data.source || 'api',
      synced_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    await this.col.updateOne(
      { name },
      { $set: doc, $setOnInsert: { created_at: new Date().toISOString() } },
      { upsert: true },
    );
    this.skills.set(name, doc);
    return doc;
  }

  async remove(name) {
    const result = await this.col.deleteOne({ name });
    this.skills.delete(name);
    return result.deletedCount > 0;
  }

  // ---------------------------------------------------------------------------
  // GitLab Group Sync — metadata only (name, description, README)
  // ---------------------------------------------------------------------------

  async syncFromGitLabGroup(groupPath = GITLAB_DEFAULT_GROUP, { filter, accessToken } = {}) {
    const token = accessToken || process.env.GITLAB_TOKEN;
    if (!token) throw new Error('GITLAB_TOKEN not set and no token provided');

    const allProjects = await fetchGitLabGroupProjects(groupPath, token);
    const projects = filter
      ? allProjects.filter((p) => p.path_with_namespace.toLowerCase().includes(filter.toLowerCase()))
      : allProjects;

    this.fastify.log.info(
      `[skills-sync] Group "${groupPath}": ${projects.length} project(s) found (${allProjects.length} total)`,
    );

    const syncedNames = [];

    for (const project of projects) {
      const repoName = project.path;
      const branch = project.default_branch || 'main';

      try {
        // Try skill.yaml/skill.json for structured metadata
        let meta = null;
        for (const candidate of ['skill.yaml', 'skill.yml', 'skill.json']) {
          const content = await fetchRepoFile(project.id, candidate, branch, token);
          if (!content) continue;
          try {
            meta = candidate.endsWith('.json') ? JSON.parse(content) : parseYaml(content);
            if (meta?.name) break;
            meta = null;
          } catch {
            meta = null;
          }
        }

        // Fetch README
        const readmeContent = await fetchRepoFile(project.id, 'README.md', branch, token)
          || await fetchRepoFile(project.id, 'readme.md', branch, token)
          || await fetchRepoFile(project.id, 'README.rst', branch, token)
          || '';

        const skillName = meta?.name || repoName;
        const skill = {
          ...meta,
          name: skillName,
          description: meta?.description || project.description || '',
          readme: readmeContent,
          source: 'gitlab-group',
          gitlab: {
            group: groupPath,
            repo: repoName,
            project_id: project.id,
            url: project.web_url,
            branch,
            http_url: project.http_url_to_repo,
          },
          status: meta?.status || 'online',
          synced_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        await this.col.updateOne(
          { name: skillName },
          { $set: skill, $setOnInsert: { created_at: new Date().toISOString() } },
          { upsert: true },
        );
        this.skills.set(skillName, skill);
        syncedNames.push(skillName);

        this.fastify.log.info(`[skills-sync] ✓ ${repoName} → skill "${skillName}"`);
      } catch (err) {
        this.fastify.log.error(`[skills-sync] ✗ Failed to sync ${repoName}: ${err.message}`);
      }
    }

    this.fastify.log.info(`[skills-sync] Group sync done: ${syncedNames.length} skills`);

    return {
      synced: syncedNames.length,
      skills: syncedNames,
      total: this.skills.size,
      group: groupPath,
    };
  }

  // ---------------------------------------------------------------------------
  // GitLab Single Project Sync (legacy)
  // ---------------------------------------------------------------------------

  async syncFromGitLab(projectPath, branch = 'main', accessToken) {
    const token = accessToken || process.env.GITLAB_TOKEN;
    if (!token) throw new Error('GITLAB_TOKEN not set and no token provided');

    const encodedPath = encodeURIComponent(projectPath);
    const tree = await gitlabApi(
      `/api/v4/projects/${encodedPath}/repository/tree?ref=${branch}&recursive=true`,
      token,
    );

    let synced = 0;

    for (const item of tree) {
      if (!/\.(ya?ml|json)$/.test(item.path)) continue;

      try {
        const fileData = await gitlabApi(
          `/api/v4/projects/${encodedPath}/repository/files/${encodeURIComponent(item.path)}?ref=${branch}`,
          token,
        );
        const decoded = Buffer.from(fileData.content, 'base64').toString('utf-8');
        const skill = item.path.endsWith('.json') ? JSON.parse(decoded) : parseYaml(decoded);

        if (skill?.name) {
          skill.source = 'gitlab';
          skill.gitlab_path = item.path;
          skill.synced_at = new Date().toISOString();
          skill.updated_at = new Date().toISOString();

          await this.col.updateOne(
            { name: skill.name },
            { $set: skill, $setOnInsert: { created_at: new Date().toISOString() } },
            { upsert: true },
          );
          this.skills.set(skill.name, skill);
          synced++;
        }
      } catch (err) {
        this.fastify.log.warn(`Failed to parse skill file ${item.path}: ${err.message}`);
      }
    }

    return { synced, total: this.skills.size, source: projectPath };
  }

  onClose() {}
}
