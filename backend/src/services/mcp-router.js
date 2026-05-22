import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const REGISTRY_PATH = path.join(process.env.SKILLS_DIR || './data', 'mcp-servers.json');

export default class McpRouterService {
  constructor(fastify) {
    this.fastify = fastify;
    this.servers = new Map(); // name -> server config
    this.toolsIndex = new Map(); // toolName -> { serverName, server }
  }

  async load() {
    if (!existsSync(REGISTRY_PATH)) {
      await mkdir(path.dirname(REGISTRY_PATH), { recursive: true });
      await writeFile(REGISTRY_PATH, '[]', 'utf-8');
      return;
    }
    const data = await readFile(REGISTRY_PATH, 'utf-8');
    const servers = JSON.parse(data || '[]');
    for (const srv of servers) {
      this.register(srv, false);
    }
    this.fastify.log.info(`Loaded ${this.servers.size} MCP servers from registry`);
  }

  async persist() {
    await writeFile(REGISTRY_PATH, JSON.stringify([...this.servers.values()], null, 2), 'utf-8');
  }

  register(config, save = true) {
    const { name, url, tools, roles, description } = config;
    const server = {
      name,
      url,
      description: description || '',
      status: config.status ?? 'unknown',
      roles: roles ?? ['developer'],
      tools: tools ?? [],
      headers: config.headers ?? {},
      created_at: config.created_at || new Date().toISOString(),
      last_probed: config.last_probed || null,
    };
    this.servers.set(name, server);

    // Index tools for routing
    for (const tool of server.tools) {
      this.toolsIndex.set(tool.name, { serverName: name, server });
    }

    if (save) this.persist().catch(() => {});
    this.fastify.log.info(`Registered MCP server: ${name} (${server.tools.length} tools)`);
  }

  unregister(name, save = true) {
    const server = this.servers.get(name);
    if (!server) return false;
    for (const tool of server.tools) {
      this.toolsIndex.delete(tool.name);
    }
    this.servers.delete(name);
    if (save) this.persist().catch(() => {});
    return true;
  }

  /**
   * Route a tool call to the appropriate MCP server.
   * Returns the server config and the full URL to forward to.
   */
  route(toolName) {
    const entry = this.toolsIndex.get(toolName);
    if (!entry) return null;
    return {
      server: entry.server,
      url: `${entry.server.url}/tools/${toolName}`,
    };
  }

  /**
   * Check if user has access to a given server based on their roles.
   */
  hasAccess(server, userRoles) {
    if (!server.roles || server.roles.length === 0) return true;
    if (!userRoles || userRoles.length === 0) return false;
    return server.roles.some((r) => userRoles.includes(r));
  }

  /**
   * Probe a server's health by hitting its root endpoint.
   */
  async probe(name) {
    const server = this.servers.get(name);
    if (!server) return { status: 'not_found' };

    try {
      const res = await fetch(server.url, {
        method: 'GET',
        signal: AbortSignal.timeout(5000),
      });
      server.status = res.ok ? 'online' : 'offline';
    } catch {
      server.status = 'offline';
    }
    server.last_probed = new Date().toISOString();
    this.persist().catch(() => {});
    return { status: server.status, last_probed: server.last_probed };
  }

  /**
   * Discover all available tools across all registered servers.
   */
  discover(userRoles) {
    const tools = [];
    for (const [name, server] of this.servers) {
      if (!this.hasAccess(server, userRoles)) continue;
      for (const tool of server.tools) {
        tools.push({
          ...tool,
          server: name,
          server_url: server.url,
        });
      }
    }
    return tools;
  }

  listAll() {
    return [...this.servers.values()];
  }

  get(name) {
    return this.servers.get(name) || null;
  }
}
