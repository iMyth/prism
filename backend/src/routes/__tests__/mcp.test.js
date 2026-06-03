import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { buildTestApp } from '../../../test/helpers/test-app.js';
import mcpRoutes from '../mcp.js';

describe('MCP routes', () => {
  let app;
  let mockRegistry;
  let mockExecutor;

  beforeEach(async () => {
    mockRegistry = {
      apis: new Map([
        ['test_api', {
          name: 'test_api',
          description: 'Test',
          input_schema: { type: 'object' },
          roles: ['developer'],
        }],
      ]),
      isApiTool: vi.fn((name) => name === 'test_api'),
      getToolsForUser: vi.fn(() => [
        { name: 'test_api', description: 'Test', inputSchema: { type: 'object' } },
      ]),
    };

    mockExecutor = {
      execute: vi.fn().mockResolvedValue({
        content: [{ type: 'text', text: 'result' }],
      }),
    };

    app = await buildTestApp(mcpRoutes, {
      decorate: {
        apiRegistry: mockRegistry,
        apiExecutor: mockExecutor,
      },
    });
  });

  afterEach(async () => {
    await app.close();
  });

  // ===== JSON-RPC via POST /api/mcp =====

  describe('POST /api/mcp (JSON-RPC)', () => {
    it('initialize returns protocolVersion, capabilities, serverInfo', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/mcp',
        payload: { jsonrpc: '2.0', method: 'initialize', id: 1 },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.jsonrpc).toBe('2.0');
      expect(body.id).toBe(1);
      expect(body.result.protocolVersion).toBe('2024-11-05');
      expect(body.result.capabilities).toEqual({
        tools: { listChanged: false },
      });
      expect(body.result.serverInfo).toEqual({
        name: 'ai-gateway',
        version: '1.0.0',
      });
    });

    it('rejects non-2.0 JSON-RPC version', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/mcp',
        payload: { jsonrpc: '1.0', method: 'initialize', id: 1 },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.error).toBeDefined();
      expect(body.error.code).toBe(-32600);
      expect(body.error.message).toBe('Invalid JSON-RPC version');
    });

    it('notifications/initialized returns 202', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/mcp',
        payload: { jsonrpc: '2.0', method: 'notifications/initialized' },
      });

      expect(res.statusCode).toBe(202);
    });

    it('tools/list returns tools for user', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/mcp',
        payload: { jsonrpc: '2.0', method: 'tools/list', id: 2 },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.id).toBe(2);
      expect(body.result.tools).toHaveLength(1);
      expect(body.result.tools[0]).toEqual({
        name: 'test_api',
        description: 'Test',
        inputSchema: { type: 'object' },
      });
    });

    it('tools/call executes and returns result', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/mcp',
        payload: {
          jsonrpc: '2.0',
          method: 'tools/call',
          params: { name: 'test_api', arguments: { q: 'hello' } },
          id: 3,
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.id).toBe(3);
      expect(body.result).toEqual({
        content: [{ type: 'text', text: 'result' }],
      });
      expect(mockExecutor.execute).toHaveBeenCalledWith(
        'test_api',
        { q: 'hello' },
        expect.objectContaining({ id: 'test-user' }),
      );
    });

    it('tools/call returns error for missing tool name', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/mcp',
        payload: {
          jsonrpc: '2.0',
          method: 'tools/call',
          params: {},
          id: 4,
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.error).toBeDefined();
      expect(body.error.code).toBe(-32602);
      expect(body.error.message).toBe('Missing tool name');
    });

    it('tools/call handles executor errors', async () => {
      mockExecutor.execute.mockRejectedValue(new Error('upstream timeout'));

      const res = await app.inject({
        method: 'POST',
        url: '/api/mcp',
        payload: {
          jsonrpc: '2.0',
          method: 'tools/call',
          params: { name: 'test_api', arguments: {} },
          id: 5,
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      // Executor errors are returned as MCP error content, not JSON-RPC errors
      expect(body.result.isError).toBe(true);
      expect(body.result.content[0].text).toBe('upstream timeout');
    });

    it('ping returns empty result', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/mcp',
        payload: { jsonrpc: '2.0', method: 'ping', id: 6 },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.id).toBe(6);
      expect(body.result).toEqual({});
    });

    it('unknown method returns -32601', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/mcp',
        payload: { jsonrpc: '2.0', method: 'nonexistent/method', id: 7 },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.error).toBeDefined();
      expect(body.error.code).toBe(-32601);
      expect(body.error.message).toMatch(/Method not found/);
    });

    it('batch requests processed', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/mcp',
        payload: [
          { jsonrpc: '2.0', method: 'initialize', id: 1 },
          { jsonrpc: '2.0', method: 'ping', id: 2 },
          { jsonrpc: '2.0', method: 'notifications/initialized' },
        ],
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      // Notifications (no id) are excluded from results
      expect(body).toHaveLength(2);
      expect(body[0].id).toBe(1);
      expect(body[0].result.protocolVersion).toBe('2024-11-05');
      expect(body[1].id).toBe(2);
      expect(body[1].result).toEqual({});
    });
  });

  // ===== REST endpoints =====

  describe('GET /api/mcp/tools', () => {
    it('returns filtered tools', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/mcp/tools',
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body).toHaveLength(1);
      expect(body[0].name).toBe('test_api');
      expect(mockRegistry.getToolsForUser).toHaveBeenCalledWith(['admin']);
    });
  });

  describe('POST /api/mcp/call', () => {
    it('executes via REST', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/mcp/call',
        payload: { tool: 'test_api', arguments: { q: 'hello' } },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.jsonrpc).toBe('2.0');
      expect(body.result).toEqual({
        content: [{ type: 'text', text: 'result' }],
      });
      expect(mockExecutor.execute).toHaveBeenCalledWith(
        'test_api',
        { q: 'hello' },
        expect.objectContaining({ id: 'test-user' }),
      );
    });

    it('returns 404 for unknown tool', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/mcp/call',
        payload: { tool: 'unknown_tool', arguments: {} },
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error).toMatch(/Tool not found/);
    });
  });
});
