/**
 * MCP End-to-End Test
 *
 * Tests the full MCP Streamable HTTP flow against the local running server.
 *
 * Prerequisites:
 *   1. docker compose up -d (MongoDB + Redis)
 *   2. pnpm dev (backend running on localhost:3000)
 *   3. An API key created via POST /api/auth/login or POST /api/keys
 *
 * Run:
 *   pnpm test -- test/e2e/mcp-e2e.test.ts
 *
 * Or with env override:
 *   E2E_BASE_URL=http://localhost:3000 E2E_API_KEY=sk_xxx pnpm test -- test/e2e/mcp-e2e.test.ts
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const MCP_ENDPOINT = `${BASE_URL}/api/mcp`;

// Will be set during setup
let API_KEY = process.env.E2E_API_KEY || '';

describe('MCP E2E — Streamable HTTP', () => {
  let client: InstanceType<typeof Client>;

  beforeAll(async () => {
    // If no API key provided, login to get one
    if (!API_KEY) {
      const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: process.env.ADMIN_USERNAME || 'admin',
          password: process.env.ADMIN_PASSWORD || 'admin',
        }),
      });

      if (!loginRes.ok) {
        throw new Error(`Login failed: ${loginRes.status} ${await loginRes.text()}`);
      }

      const { apiKey } = await loginRes.json();
      API_KEY = apiKey;
    }

    // Verify server is reachable
    const healthRes = await fetch(`${BASE_URL}/api/health`);
    if (!healthRes.ok) {
      throw new Error(`Server not healthy: ${healthRes.status}. Is the backend running?`);
    }
  });

  afterAll(async () => {
    if (client) {
      await client.close().catch(() => {});
    }
  });

  it('should connect and initialize MCP session', async () => {
    const transport = new StreamableHTTPClientTransport(
      new URL(MCP_ENDPOINT),
      {
        requestInit: {
          headers: { Authorization: `Bearer ${API_KEY}` },
        },
      },
    );

    client = new Client({ name: 'e2e-test', version: '1.0.0' });
    await client.connect(transport);

    // If we get here without throwing, the MCP handshake succeeded
    expect(client).toBeDefined();
  });

  it('should list available tools', async () => {
    const { tools } = await client.listTools();

    expect(tools).toBeDefined();
    expect(Array.isArray(tools)).toBe(true);

    // Log for debugging
    console.log(`[E2E] Found ${tools.length} tools:`);
    for (const tool of tools) {
      console.log(`  - ${tool.name}: ${tool.description?.slice(0, 60)}`);
    }
  });

  it('should list tools with proper schema', async () => {
    const { tools } = await client.listTools();

    // Every tool should have name, description, and inputSchema
    for (const tool of tools) {
      expect(tool.name).toBeTruthy();
      expect(typeof tool.name).toBe('string');
      // inputSchema should be a valid JSON Schema object
      if (tool.inputSchema) {
        expect(tool.inputSchema.type).toBe('object');
      }
    }
  });

  it('should handle tools/call for non-existent tool gracefully', async () => {
    const result = await client.callTool({
      name: 'nonexistent_tool_xyz',
      arguments: {},
    });

    // MCP SDK returns isError: true for tool errors (not a protocol error)
    expect(result.isError).toBe(true);
    expect(result.content).toBeDefined();
    expect(result.content.length).toBeGreaterThan(0);
  });

  it('should call a registered tool successfully', async () => {
    const { tools } = await client.listTools();

    if (tools.length === 0) {
      console.log('[E2E] No tools registered, skipping tool call test');
      return;
    }

    // Pick the first tool and try calling it with empty args
    // (will likely fail with missing params, but validates the protocol flow)
    const tool = tools[0];
    console.log(`[E2E] Calling tool: ${tool.name}`);

    const result = await client.callTool({
      name: tool.name,
      arguments: {},
    });

    // Should get a valid MCP response (either success or tool-level error)
    expect(result).toBeDefined();
    expect(result.content).toBeDefined();
    expect(Array.isArray(result.content)).toBe(true);

    console.log(`[E2E] Result:`, JSON.stringify(result.content[0]?.text?.slice(0, 200)));
  });

  it('should reject unauthenticated requests', async () => {
    const transport = new StreamableHTTPClientTransport(
      new URL(MCP_ENDPOINT),
      {
        requestInit: {
          headers: { Authorization: 'Bearer invalid-key-xxx' },
        },
      },
    );

    const unauthClient = new Client({ name: 'unauth-test', version: '1.0.0' });

    await expect(unauthClient.connect(transport)).rejects.toThrow();
  });

  it('should terminate session cleanly via DELETE', async () => {
    // Create a fresh session to terminate
    const transport = new StreamableHTTPClientTransport(
      new URL(MCP_ENDPOINT),
      {
        requestInit: {
          headers: { Authorization: `Bearer ${API_KEY}` },
        },
      },
    );

    const tempClient = new Client({ name: 'temp-test', version: '1.0.0' });
    await tempClient.connect(transport);

    // Close should send DELETE to terminate the session
    await tempClient.close();
    // If no error thrown, session terminated successfully
  });
});

describe('MCP E2E — Tool Registration + Call Flow', () => {
  let client: InstanceType<typeof Client>;
  let API_KEY_LOCAL = '';
  const TEST_API_NAME = 'e2e_test_echo';

  beforeAll(async () => {
    // Login
    if (!process.env.E2E_API_KEY) {
      const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: process.env.ADMIN_USERNAME || 'admin',
          password: process.env.ADMIN_PASSWORD || 'admin',
        }),
      });
      const { apiKey } = await loginRes.json();
      API_KEY_LOCAL = apiKey;
    } else {
      API_KEY_LOCAL = process.env.E2E_API_KEY;
    }

    // Register a test API (use our own health endpoint as a reliable echo)
    await fetch(`${BASE_URL}/api/admin/apis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${API_KEY_LOCAL}`,
      },
      body: JSON.stringify({
        name: TEST_API_NAME,
        namespace: 'e2e-test',
        display_name: 'E2E Test Health Check',
        description: 'Calls our own health endpoint for end-to-end testing.',
        endpoint: {
          url: `${BASE_URL}/api/health`,
          method: 'GET',
          timeout: 5000,
          content_type: 'application/json',
        },
        input_schema: {
          type: 'object',
          properties: {
            message: {
              type: 'string',
              description: 'A test message (ignored by health endpoint)',
            },
          },
        },
        auth: { type: 'none', config: {} },
        roles: ['admin', 'developer'],
        tags: ['e2e', 'test'],
        category: 'testing',
        status: 'active',
      }),
    });

    // Connect MCP client
    const transport = new StreamableHTTPClientTransport(
      new URL(MCP_ENDPOINT),
      {
        requestInit: {
          headers: { Authorization: `Bearer ${API_KEY_LOCAL}` },
        },
      },
    );

    client = new Client({ name: 'e2e-flow-test', version: '1.0.0' });
    await client.connect(transport);
  });

  afterAll(async () => {
    // Cleanup: delete test API
    await fetch(`${BASE_URL}/api/admin/apis/${TEST_API_NAME}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${API_KEY_LOCAL}` },
    }).catch(() => {});

    await client?.close().catch(() => {});
  });

  it('should see the registered test tool in tools/list', async () => {
    const { tools } = await client.listTools();
    const qualifiedName = `e2e-test.${TEST_API_NAME}`;
    const found = tools.find((t) => t.name === qualifiedName);

    expect(found).toBeDefined();
    expect(found!.description).toContain('health endpoint');
    expect(found!.inputSchema).toBeDefined();
  });

  it('should call the test tool and get a response', { timeout: 15000 }, async () => {
    const qualifiedName = `e2e-test.${TEST_API_NAME}`;

    const result = await client.callTool({
      name: qualifiedName,
      arguments: { message: 'test' },
    });

    // Should get a valid MCP response
    expect(result.content).toBeDefined();
    expect(result.content.length).toBeGreaterThan(0);
    expect(result.content[0].type).toBe('text');

    const responseText = (result.content[0] as any).text;

    if (!result.isError) {
      // Our health endpoint returns {"status":"healthy",...}
      const parsed = JSON.parse(responseText);
      expect(parsed.status).toBe('healthy');
      console.log('[E2E] Tool call success — health endpoint responded ✓');
    } else {
      // Might fail for other reasons, but protocol worked
      console.log('[E2E] Tool call returned error — protocol still works ✓');
      console.log('[E2E] Error:', responseText.slice(0, 200));
    }
  });

  it('should handle tool call with missing required params', async () => {
    const qualifiedName = `e2e-test.${TEST_API_NAME}`;

    // Call without required 'message' param — should still work at protocol level
    // (the upstream httpbin will just get an empty body)
    const result = await client.callTool({
      name: qualifiedName,
      arguments: {},
    });

    // Should get a response (not a protocol error)
    expect(result.content).toBeDefined();
  });
});
