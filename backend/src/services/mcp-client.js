/**
 * Lightweight MCP Streamable HTTP client.
 * Handles the JSON-RPC handshake (initialize → initialized → method)
 * and parses both JSON and SSE responses.
 */

const MCP_PROTOCOL_VERSION = '2024-11-05';

const CLIENT_INFO = {
  name: 'ai-platform',
  version: '1.0.0',
};

/**
 * Parse an SSE or JSON response from an MCP server.
 * Returns the parsed JSON-RPC result.
 */
function parseMcpResponse(body, contentType) {
  if (contentType?.includes('text/event-stream')) {
    // Parse SSE: look for "data:" lines containing our JSON-RPC response
    const lines = body.split('\n');
    for (const line of lines) {
      if (line.startsWith('data:')) {
        const jsonStr = line.slice(5).trim();
        if (jsonStr) {
          try {
            const parsed = JSON.parse(jsonStr);
            if (parsed.result || parsed.error) return parsed;
          } catch { /* skip non-JSON data lines */ }
        }
      }
    }
    throw new Error('No valid JSON-RPC response found in SSE stream');
  }

  // Direct JSON response
  return JSON.parse(body);
}

/**
 * Send a JSON-RPC request to an MCP server via Streamable HTTP.
 * Handles initialize handshake automatically.
 *
 * @param {string} url      - MCP server endpoint
 * @param {string} method   - JSON-RPC method (e.g. "tools/list")
 * @param {object} params   - method params
 * @param {object} headers  - extra HTTP headers (auth etc.)
 * @param {object} [opts]
 * @param {boolean} [opts.skipInit]  - skip initialize handshake
 * @param {number}  [opts.timeout]   - request timeout in ms
 * @returns {Promise<any>}  - the "result" field from the JSON-RPC response
 */
export async function mcpRequest(url, method, params = {}, headers = {}, opts = {}) {
  const { skipInit = false, timeout = 15000 } = opts;
  const baseHeaders = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    ...headers,
  };

  let sessionId = null;

  // Step 1: Initialize (unless skipped)
  if (!skipInit) {
    const initBody = JSON.stringify({
      jsonrpc: '2.0',
      method: 'initialize',
      params: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: CLIENT_INFO,
      },
      id: 1,
    });

    const initRes = await fetch(url, {
      method: 'POST',
      headers: baseHeaders,
      body: initBody,
      signal: AbortSignal.timeout(timeout),
    });

    if (!initRes.ok) {
      throw new Error(`MCP initialize failed: ${initRes.status} ${initRes.statusText}`);
    }

    // Capture session ID if server sends one
    sessionId = initRes.headers.get('mcp-session-id');

    const initBody_ = await initRes.text();
    const initParsed = parseMcpResponse(initBody_, initRes.headers.get('content-type'));
    if (initParsed.error) {
      throw new Error(`MCP initialize error: ${JSON.stringify(initParsed.error)}`);
    }

    // Step 2: Send initialized notification (no id = notification)
    await fetch(url, {
      method: 'POST',
      headers: {
        ...baseHeaders,
        ...(sessionId ? { 'mcp-session-id': sessionId } : {}),
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'notifications/initialized',
      }),
      signal: AbortSignal.timeout(timeout),
    }).catch(() => {
      // Notification — ignore errors
    });
  }

  // Step 3: Send the actual request
  const reqHeaders = {
    ...baseHeaders,
    ...(sessionId ? { 'mcp-session-id': sessionId } : {}),
  };

  const reqBody = JSON.stringify({
    jsonrpc: '2.0',
    method,
    params,
    id: 2,
  });

  const res = await fetch(url, {
    method: 'POST',
    headers: reqHeaders,
    body: reqBody,
    signal: AbortSignal.timeout(timeout),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`MCP ${method} failed: ${res.status} ${res.statusText} — ${errText.slice(0, 200)}`);
  }

  const resText = await res.text();
  const resCt = res.headers.get('content-type');
  const parsed = parseMcpResponse(resText, resCt);

  if (parsed.error) {
    throw new Error(`MCP ${method} error: ${parsed.error.message || JSON.stringify(parsed.error)}`);
  }

  return parsed.result;
}

/**
 * Discover tools from an MCP server.
 * Returns array of { name, description, inputSchema }.
 */
export async function discoverTools(url, headers = {}) {
  const result = await mcpRequest(url, 'tools/list', {}, headers);
  return result.tools || [];
}

/**
 * Call a tool on an MCP server.
 */
export async function callTool(url, toolName, args = {}, headers = {}) {
  return mcpRequest(url, 'tools/call', { name: toolName, arguments: args }, headers);
}

/**
 * Quick health check — tries initialize only.
 * Returns { ok: boolean, latency: number, error?: string }
 */
export async function pingServer(url, headers = {}) {
  const start = Date.now();
  try {
    const result = await mcpRequest(url, 'initialize', {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: CLIENT_INFO,
    }, headers, { skipInit: true, timeout: 8000 });
    return { ok: true, latency: Date.now() - start, info: result?.serverInfo || null };
  } catch (err) {
    return { ok: false, latency: Date.now() - start, error: err.message };
  }
}
