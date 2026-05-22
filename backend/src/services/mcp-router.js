const COLLECTION = 'mcp_servers';

export default class McpRouterService {
  constructor(fastify) {
    this.fastify = fastify;
    this.servers = new Map(); // name -> server config (in-memory cache)
    this.toolsIndex = new Map(); // toolName -> { serverName, server }
    this.col = null; // MongoDB collection
  }

  async init() {
    this.col = this.fastify.mongo.collection(COLLECTION);
    await this.col.createIndex({ name: 1 }, { unique: true });
  }

  /** Load all MCP servers from MongoDB into memory cache */
  async loadFromDB() {
    if (!this.col) await this.init();

    this.servers.clear();
    this.toolsIndex.clear();

    const docs = await this.col.find({}).toArray();
    for (const doc of docs) {
      this.registerInMemory(doc, false);
    }

    this.fastify.log.info(`Loaded ${this.servers.size} MCP servers from MongoDB`);
  }

  /** Keep backward-compat alias */
  async load() {
    return this.loadFromDB();
  }

  /** Add to in-memory maps only (no DB write) */
  registerInMemory(config, _save) {
    const { name, url, tools, roles, description } = config;
    const server = {
      ...config,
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

    for (const tool of server.tools) {
      this.toolsIndex.set(tool.name, { serverName: name, server });
    }

    this.fastify.log.info(`Registered MCP server: ${name} (${server.tools.length} tools)`);
  }

  /** Register a new server (upsert to MongoDB + memory) */
  async register(config) {
    const doc = {
      ...config,
      description: config.description || '',
      status: config.status ?? 'unknown',
      roles: config.roles ?? ['developer'],
      tools: config.tools ?? [],
      headers: config.headers ?? {},
      updated_at: new Date().toISOString(),
    };

    await this.col.updateOne(
      { name: config.name },
      { $set: doc, $setOnInsert: { created_at: new Date().toISOString() } },
      { upsert: true },
    );

    this.registerInMemory(doc, false);
  }

  /** Unregister a server (delete from MongoDB + memory) */
  async unregister(name) {
    const result = await this.col.deleteOne({ name });
    const server = this.servers.get(name);
    if (server) {
      for (const tool of server.tools) {
        this.toolsIndex.delete(tool.name);
      }
      this.servers.delete(name);
    }
    return result.deletedCount > 0 || !!server;
  }

  /** Route a tool call to the appropriate MCP server */
  route(toolName) {
    const entry = this.toolsIndex.get(toolName);
    if (!entry) return null;
    return {
      server: entry.server,
      url: `${entry.server.url}/tools/${toolName}`,
    };
  }

  /** Check if user has access to a given server based on their roles */
  hasAccess(server, userRoles) {
    if (!server.roles || server.roles.length === 0) return true;
    if (!userRoles || userRoles.length === 0) return false;
    return server.roles.some((r) => userRoles.includes(r));
  }

  /** Probe a server's health */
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

    // Update in MongoDB
    await this.col.updateOne(
      { name },
      { $set: { status: server.status, last_probed: server.last_probed } },
    );

    return { status: server.status, last_probed: server.last_probed };
  }

  /** Discover all available tools across all registered servers */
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

  /**
   * Sync MCP servers from all repositories under a GitLab group
   * Each repo should have mcp-server.json or mcp-server.yaml in root
   */
  async syncFromGitLabGroup(groupPath, accessToken) {
    if (!accessToken) {
      throw new Error('GitLab access token is required');
    }

    const baseUrl = process.env.GITLAB_URL || 'https://gitlab.twyfordtile.com';

    // Fetch all projects in the group
    const projectsUrl = `${baseUrl}/api/v4/groups/${encodeURIComponent(groupPath)}/projects?per_page=100`;
    const projectsRes = await fetch(projectsUrl, {
      headers: { 'PRIVATE-TOKEN': accessToken },
    });

    if (!projectsRes.ok) {
      throw new Error(`Failed to fetch GitLab group projects: ${projectsRes.statusText}`);
    }

    const projects = await projectsRes.json();
    let synced = 0;
    let errors = 0;

    for (const project of projects) {
      try {
        // Try to fetch mcp-server.json first, then mcp-server.yaml
        let metadata = null;
        let metadataSource = null;

        for (const filename of ['mcp-server.json', 'mcp-server.yaml', 'mcp-server.yml']) {
          try {
            const fileUrl = `${baseUrl}/api/v4/projects/${project.id}/repository/files/${encodeURIComponent(filename)}/raw`;
            const fileRes = await fetch(fileUrl, {
              headers: { 'PRIVATE-TOKEN': accessToken },
            });

            if (fileRes.ok) {
              const content = await fileRes.text();
              if (filename.endsWith('.json')) {
                metadata = JSON.parse(content);
              } else {
                // Simple YAML parsing - assuming key: value format
                metadata = {};
                for (const line of content.split('\n')) {
                  const match = line.match(/^([^:]+):\s*(.+)$/);
                  if (match) {
                    const key = match[1].trim();
                    const value = match[2].trim();
                    // Try to parse arrays and objects
                    if (value.startsWith('[') || value.startsWith('{')) {
                      metadata[key] = JSON.parse(value.replace(/'/g, '"'));
                    } else {
                      metadata[key] = value.replace(/^['"]|['"]$/g, '');
                    }
                  }
                }
              }
              metadataSource = filename;
              break;
            }
          } catch (e) {
            // File not found or parse error, try next
          }
        }

        if (!metadata) {
          this.fastify.log.warn(`[mcp-sync] No metadata file found in ${project.path_with_namespace}, skipping`);
          errors++;
          continue;
        }

        // Fetch README
        let readme = '';
        for (const readmeFile of ['README.md', 'readme.md']) {
          try {
            const readmeUrl = `${baseUrl}/api/v4/projects/${project.id}/repository/files/${encodeURIComponent(readmeFile)}/raw`;
            const readmeRes = await fetch(readmeUrl, { headers: { 'PRIVATE-TOKEN': accessToken } });
            if (readmeRes.ok) {
              readme = await readmeRes.text();
              break;
            }
          } catch { /* skip */ }
        }

        // Use repo name as server name if not specified
        const serverName = metadata.name || project.path;
        const serverConfig = {
          name: serverName,
          url: metadata.url || '',
          description: metadata.description || project.description || '',
          readme,
          status: metadata.status || 'unknown',
          roles: Array.isArray(metadata.roles) ? metadata.roles : ['developer'],
          tools: Array.isArray(metadata.tools) ? metadata.tools : [],
          headers: metadata.headers || {},
          gitlab: {
            group: groupPath,
            repo: project.path,
            project_id: project.id,
            url: project.web_url,
            branch: project.default_branch,
            metadata_source: metadataSource,
          },
          synced_at: new Date().toISOString(),
        };

        await this.register(serverConfig);
        synced++;

        this.fastify.log.info(`[mcp-sync] ✓ Synced ${serverName} from ${project.path_with_namespace}`);
      } catch (err) {
        errors++;
        this.fastify.log.error(`[mcp-sync] ✗ Failed to sync ${project.path_with_namespace}: ${err.message}`);
      }
    }

    return {
      synced,
      errors,
      total: this.servers.size,
      group: groupPath,
    };
  }
}
