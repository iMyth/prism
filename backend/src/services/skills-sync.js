import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { existsSync, watch } from 'node:fs';
import path from 'node:path';
import { parseYaml } from './yaml-parser.js';

const SKILLS_DIR = path.join(process.env.SKILLS_DIR || './data', 'skills');
const INDEX_PATH = path.join(SKILLS_DIR, '_index.json');

/**
 * Serialize a JS object to simple YAML.
 */
function toYaml(obj, indent = 0) {
  const lines = [];
  const pad = '  '.repeat(indent);

  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined || value === null) continue;

    if (Array.isArray(value)) {
      if (value.length === 0) {
        lines.push(`${pad}${key}: []`);
      } else if (typeof value[0] === 'object' && value[0] !== null) {
        lines.push(`${pad}${key}:`);
        for (const item of value) {
          const entries = Object.entries(item);
          if (entries.length === 0) continue;
          const [firstKey, firstVal] = entries[0];
          lines.push(`${pad}  - ${firstKey}: ${formatScalar(firstVal)}`);
          for (const [k, v] of entries.slice(1)) {
            if (typeof v === 'object' && !Array.isArray(v)) {
              lines.push(`${pad}    ${k}:`);
              for (const [sk, sv] of Object.entries(v)) {
                lines.push(`${pad}      ${sk}: ${formatScalar(sv)}`);
              }
            } else {
              lines.push(`${pad}    ${k}: ${formatScalar(v)}`);
            }
          }
        }
      } else {
        // Simple scalar array
        lines.push(`${pad}${key}:`);
        for (const item of value) {
          lines.push(`${pad}  - ${formatScalar(item)}`);
        }
      }
    } else if (typeof value === 'object') {
      lines.push(`${pad}${key}:`);
      lines.push(toYaml(value, indent + 1));
    } else {
      lines.push(`${pad}${key}: ${formatScalar(value)}`);
    }
  }
  return lines.join('\n');
}

function formatScalar(v) {
  if (typeof v === 'string') {
    if (v.includes(':') || v.includes('#') || v.includes('"')) return `"${v.replace(/"/g, '\\"')}"`;
    return v;
  }
  return String(v);
}

/**
 * SkillsSync manages skills as YAML/JSON files in a directory.
 * Supports local filesystem and GitLab sync.
 */
export default class SkillsSync {
  constructor(fastify) {
    this.fastify = fastify;
    this.skills = new Map();
    this.watcher = null;
  }

  async init() {
    await mkdir(SKILLS_DIR, { recursive: true });
    await this.loadLocal();
    this.startWatcher();
    this.fastify.log.info(`SkillsSync initialized with ${this.skills.size} skills`);
  }

  async loadLocal() {
    const files = await readdir(SKILLS_DIR);
    const skillFiles = files.filter((f) => /\.(ya?ml|json)$/.test(f) && f !== '_index.json');

    this.skills.clear();
    for (const file of skillFiles) {
      try {
        const content = await readFile(path.join(SKILLS_DIR, file), 'utf-8');
        const skill = file.endsWith('.json')
          ? JSON.parse(content)
          : parseYaml(content);

        if (skill?.name) {
          skill.source = 'local';
          skill.synced_at = new Date().toISOString();
          this.skills.set(skill.name, skill);
        }
      } catch (err) {
        this.fastify.log.warn(`Failed to load skill file ${file}: ${err.message}`);
      }
    }
  }

  startWatcher() {
    if (this.watcher) return;
    try {
      this.watcher = watch(SKILLS_DIR, async (event, filename) => {
        if (!filename || filename === '_index.json') return;
        this.fastify.log.info(`Skill file changed: ${filename} (${event})`);
        await this.loadLocal();
      });
    } catch {
      // fs.watch not supported
    }
  }

  async syncFromGitLab(projectPath, branch = 'main', accessToken) {
    const token = accessToken || process.env.GITLAB_TOKEN;
    if (!token) throw new Error('GITLAB_TOKEN not set and no token provided');

    const baseUrl = process.env.GITLAB_URL || 'https://gitlab.twyfordtile.com';
    const encodedPath = encodeURIComponent(projectPath);
    const apiUrl = `${baseUrl}/api/v4/projects/${encodedPath}%2Fskills/repository/tree?ref=${branch}&recursive=true`;

    const headers = { 'PRIVATE-TOKEN': token, Accept: 'application/json' };
    const res = await fetch(apiUrl, { headers });
    if (!res.ok) throw new Error(`GitLab API error: ${res.status} ${res.statusText}`);

    const tree = await res.json();
    let synced = 0;

    for (const item of tree) {
      if (!/\.(ya?ml|json)$/.test(item.path)) continue;

      const contentUrl = `${baseUrl}/api/v4/projects/${encodedPath}%2Fskills/repository/files/${encodeURIComponent(item.path)}?ref=${branch}`;
      const contentRes = await fetch(contentUrl, { headers });
      if (!contentRes.ok) continue;

      const { content } = await contentRes.json();
      const decoded = Buffer.from(content, 'base64').toString('utf-8');

      try {
        const skill = item.path.endsWith('.json') ? JSON.parse(decoded) : parseYaml(decoded);
        if (skill?.name) {
          skill.source = 'gitlab';
          skill.gitlab_path = item.path;
          skill.synced_at = new Date().toISOString();
          this.skills.set(skill.name, skill);

          const localFile = path.join(SKILLS_DIR, `${skill.name}.yaml`);
          await writeFile(localFile, toYaml(skill), 'utf-8');
          synced++;
        }
      } catch (err) {
        this.fastify.log.warn(`Failed to parse skill file ${item.path}: ${err.message}`);
      }
    }

    await this.saveIndex();
    this.fastify.log.info(`GitLab sync complete: ${synced} skills synced from ${projectPath}`);
    return { synced, total: this.skills.size, source: projectPath };
  }

  async saveIndex() {
    const index = [...this.skills.values()];
    await writeFile(INDEX_PATH, JSON.stringify(index, null, 2), 'utf-8');
  }

  get(name) { return this.skills.get(name) || null; }

  list(status) {
    const all = [...this.skills.values()];
    return status ? all.filter((s) => s.status === status) : all;
  }

  async upskill(name, data) {
    const skill = { name, ...data, source: 'api', synced_at: new Date().toISOString() };
    this.skills.set(name, skill);

    const localFile = path.join(SKILLS_DIR, `${name}.yaml`);
    await writeFile(localFile, toYaml(skill), 'utf-8');
    await this.saveIndex();
    return skill;
  }

  async remove(name) {
    this.skills.delete(name);
    const localFile = path.join(SKILLS_DIR, `${name}.yaml`);
    if (existsSync(localFile)) {
      const { unlink } = await import('node:fs/promises');
      await unlink(localFile);
    }
    await this.saveIndex();
    return true;
  }

  onClose() {
    if (this.watcher) { this.watcher.close(); this.watcher = null; }
  }
}
