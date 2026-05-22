import { discoverTools, pingServer } from './mcp-client.js';

const COLLECTION = 'mcp_servers';

export default class McpRouterService {
  constructor(fastify) {
    this.fastify = fastify;
    this.servers = new Map();
    this.toolsIndex = new Map();
    this.col = null;
  }

  async init() {
    this.col = this.fastify.mongo.collection(COLLECTION);
    await this.col.createIndex({ name: 1 }, { unique: true });
  }

  async loadFromDB() {
    if (!this.col) await this.init();
    this.servers.clear();
    this.toolsIndex.clear();
    const docs = await this.col.find({}).toArray();
    for (const doc of docs) {
      this._addToMemory(doc);
    }
    this.fastify.log.info(`Loaded ${this.servers.size} MCP servers from MongoDB`);
  }

  async load() {
    return this.loadFromDB();
  }

  /** Add server to in-memory maps (no DB write) */
  _addToMemory(config) {
    const server = {
      ...config,
      name: config.name,
      url: config.url,
      description: config.description || '',
      status: config.status ?? 'unknown',
      roles: config.roles ?? ['developer'],
      tools: config.tools ?? [],
      headers: config.headers ?? {},
      created_at: config.created_at || new Date().toISOString(),
      last_probed: config.last_probed || null,
    };
    this.servers.set(server.name, server);
    for (const tool of server.tools) {
      this.toolsIndex.set(tool.name, { serverName: server.name, server });
    }
    this.fastify.log.info(`Registered MCP server: ${server.name} (${server.tools.length} tools)`);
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

    // Remove old tools from index before re-adding
    const old = this.servers.get(config.name);
    if (old) {
      for (const tool of old.tools) {
        this.toolsIndex.delete(tool.name);
      }
    }
    this._addToMemory(doc);
    return doc;
  }

  /** Unregister a server */
  async unregister(name) {
    const server = this.servers.get(name);
    if (server) {
      for (const tool of server.tools) {
        this.toolsIndex.delete(tool.name);
      }
      this.servers.delete(name);
    }
    const result = await this.col.deleteOne({ name });
    return result.deletedCount > 0 || !!server;
  }

  /**
   * Discover tools from an MCP server via tools/list.
   * Updates the server record in DB and memory.
   * Returns { tools, status, latency, error? }
   */
  async discover(name) {
    const server = this.servers.get(name);
    if (!server) return { status: 'not_found' };

    const start = Date.now();
    try {
      const tools = await discoverTools(server.url, server.headers);
      const latency = Date.now() - start;

      // Update server tools
      // Remove old tools from index
      for (const tool of server.tools) {
        this.toolsIndex.delete(tool.name);
      }

      server.tools = tools.map((t) => ({
        name: t.name,
        description: t.description || '',
        inputSchema: t.inputSchema || t.input_schema || {},
      }));
      server.status = 'online';
      server.last_probed = new Date().toISOString();
      server.probe_latency = latency;
      server.updated_at = new Date().toISOString();

      // Re-index tools
      for (const tool of server.tools) {
        this.toolsIndex.set(tool.name, { serverName: name, server });
      }

      // Persist to DB
      await this.col.updateOne(
        { name },
        { $set: { tools: server.tools, status: server.status, last_probed: server.last_probed, probe_latency: latency, updated_at: server.updated_at } },
      );

      this.fastify.log.info(`[mcp-discover] ${name}: found ${tools.length} tools (${latency}ms)`);
      return { tools: server.tools, status: 'online', latency };
    } catch (err) {
      server.status = 'offline';
      server.last_probed = new Date().toISOString();
      server.probe_error = err.message;

      await this.col.updateOne(
        { name },
        { $set: { status: 'offline', last_probed: server.last_probed, probe_error: err.message } },
      );

      this.fastify.log.error(`[mcp-discover] ${name} failed: ${err.message}`);
      return { tools: [], status: 'offline', latency: Date.now() - start, error: err.message };
    }
  }

  /**
   * Quick health check via MCP initialize.
   */
  async probe(name) {
    const server = this.servers.get(name);
    if (!server) return { status: 'not_found' };

    const result = await pingServer(server.url, server.headers);
    server.status = result.ok ? 'online' : 'offline';
    server.last_probed = new Date().toISOString();
    server.probe_latency = result.latency;

    if (!result.ok) server.probe_error = result.error;

    await this.col.updateOne(
      { name },
      { $set: { status: server.status, last_probed: server.last_probed, probe_latency: result.latency, ...(result.ok ? {} : { probe_error: result.error }) } },
    );

    return { status: server.status, latency: result.latency, info: result.info, error: result.error };
  }

  /** Route a tool call to the appropriate MCP server */
  route(toolName) {
    const entry = this.toolsIndex.get(toolName);
    if (!entry) return null;
    return { server: entry.server, toolName };
  }

  /** Check if user has access */
  hasAccess(server, userRoles) {
    if (!server.roles || server.roles.length === 0) return true;
    if (!userRoles || userRoles.length === 0) return false;
    return server.roles.some((r) => userRoles.includes(r));
  }

  /** Discover all available tools across all registered servers */
  discoverAll(userRoles) {
    const tools = [];
    for (const [name, server] of this.servers) {
      if (!this.hasAccess(server, userRoles)) continue;
      for (const tool of server.tools) {
        tools.push({ ...tool, server: name, server_url: server.url });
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
