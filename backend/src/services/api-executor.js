/**
 * ApiExecutorService — executes registered legacy APIs at runtime.
 * Translates MCP tool calls into HTTP requests and maps responses back
 * to MCP content format.
 */

export default class ApiExecutorService {
  constructor(fastify) {
    this.fastify = fastify;
    this.log = fastify.log;
  }

  /**
   * Execute a registered API by name.
   * Flow: lookup → AuthZ → rate limit → build → auth → circuit breaker → send → map → audit
   * @param {string} apiName  - registered API name (MCP tool name)
   * @param {object} args     - arguments from MCP tools/call
   * @param {object} user     - request.user from auth
   * @returns {Promise<{ content: Array<{type: string, text: string}>, isError?: boolean }>}
   */
  async execute(apiName, args = {}, user = {}) {
    const registry = this.fastify.apiRegistry;
    const api = registry.getApi(apiName);
    const userId = user.id || 'anonymous';
    const start = Date.now();

    if (!api) {
      return {
        content: [{ type: 'text', text: `API "${apiName}" not found or inactive` }],
        isError: true,
      };
    }

    // AuthZ check
    if (!registry._hasAccess(api, user.roles)) {
      return {
        content: [{
          type: 'text',
          text: `Access denied: required roles ${JSON.stringify(api.roles)}, your roles ${JSON.stringify(user.roles)}`,
        }],
        isError: true,
      };
    }

    // Scope check: does the API key have permission to call this specific API?
    const apiScopes = user.scopes?.apis;
    if (apiScopes && !apiScopes.includes('*') && !apiScopes.includes(apiName)) {
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            error: 'Access denied: this API key does not have permission to call this API',
            api_name: apiName,
            allowed_apis: apiScopes,
          }),
        }],
        isError: true,
      };
    }

    // ── Rate limit check ──────────────────────────────────────
    const rateLimiter = this.fastify.rateLimiter;
    if (rateLimiter) {
      const rlResult = await rateLimiter.checkApi(apiName, userId, api.rate_limit || {});
      if (!rlResult.allowed) {
        const latency = Date.now() - start;
        this.log.warn(`[api-exec] ${apiName}: rate limited (${rlResult.limitType}) for user ${userId}`);
        this._auditLog({
          user: userId, action: 'rate_limited', apiName,
          requestSummary: this._summarizeArgs(args),
          responseStatus: 429, latencyMs: latency,
          error: `Rate limit exceeded: ${rlResult.limitType}`,
        });
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              error: 'Rate limit exceeded',
              limit_type: rlResult.limitType,
              retry_after_ms: rlResult.resetAt - Date.now(),
            }),
          }],
          isError: true,
        };
      }
    }

    try {
      const req = this._buildRequest(api, args);
      this._applyAuth(req.headers, api.auth);

      this.log.info(`[api-exec] ${apiName}: ${req.method} ${req.url}`);

      // ── Send through circuit breaker ────────────────────────
      const cbManager = this.fastify.circuitBreaker;
      let res;

      if (cbManager) {
        const cbConfig = {
          timeout: api.endpoint.timeout,
          ...(api.circuit_breaker || {}),
        };
        try {
          res = await cbManager.fire(apiName, cbConfig, () => this._sendRequest(req, api.endpoint.timeout));
        } catch (cbErr) {
          // Circuit breaker is open
          if (cbErr.message?.includes('Breaker is open') || cbErr.code === 'EOPENBREAKER') {
            const latency = Date.now() - start;
            this.log.warn(`[api-exec] ${apiName}: circuit breaker OPEN`);
            this._auditLog({
              user: userId, action: 'circuit_open', apiName,
              requestSummary: this._summarizeArgs(args),
              responseStatus: 0, latencyMs: latency,
              error: 'Circuit breaker is open — upstream protected',
            });
            return {
              content: [{
                type: 'text',
                text: JSON.stringify({
                  error: 'Service temporarily unavailable (circuit breaker open)',
                  retry_after_ms: api.circuit_breaker?.recovery_timeout || 30000,
                }),
              }],
              isError: true,
            };
          }
          throw cbErr; // re-throw other errors
        }
      } else {
        res = await this._sendRequest(req, api.endpoint.timeout);
      }

      const mapped = this._mapResponse(res.statusCode, res.body, api.response);
      const latency = Date.now() - start;
      this.log.info(`[api-exec] ${apiName}: ${res.statusCode} (${latency}ms)`);

      // ── Audit log (success) ─────────────────────────────────
      this._auditLog({
        user: userId, action: 'api_call', apiName,
        requestSummary: this._summarizeArgs(args),
        responseStatus: res.statusCode, latencyMs: latency,
        error: res.statusCode >= 400 ? `Upstream returned ${res.statusCode}` : null,
      });

      return mapped;
    } catch (err) {
      const latency = Date.now() - start;
      this.log.error(`[api-exec] ${apiName} failed (${latency}ms): ${err.message}`);

      // ── Audit log (error) ───────────────────────────────────
      this._auditLog({
        user: userId, action: 'api_call', apiName,
        requestSummary: this._summarizeArgs(args),
        responseStatus: 0, latencyMs: latency,
        error: err.message,
      });

      return this._handleError(err, api.response);
    }
  }

  /**
   * Audit log helper (fire-and-forget).
   */
  _auditLog(entry) {
    this.fastify.auditLogger?.log(entry);
  }

  /**
   * Summarize request arguments for audit (truncate to 500 chars).
   */
  _summarizeArgs(args) {
    try {
      const str = JSON.stringify(args);
      return str.length > 500 ? str.slice(0, 497) + '...' : str;
    } catch {
      return '[unserializable]';
    }
  }

  /**
   * Build an HTTP request from API definition + flat arguments.
   */
  _buildRequest(api, args) {
    let url = api.endpoint.url;

    // Auto-prepend https:// if no protocol specified
    if (url && !/^https?:\/\//i.test(url)) {
      url = `https://${url}`;
    }

    const params = api.parameters || [];

    // Path substitution: /users/{id} → /users/42
    for (const p of params.filter((p) => p.in === 'path')) {
      const value = args[p.name];
      if (value === undefined && p.required) {
        throw new Error(`Missing required path parameter: ${p.name}`);
      }
      if (value !== undefined) {
        url = url.replace(`{${p.name}}`, encodeURIComponent(String(value)));
      }
    }

    // Query string
    const qs = new URLSearchParams();
    for (const p of params.filter((p) => p.in === 'query')) {
      const value = args[p.name];
      if (value !== undefined) {
        if (Array.isArray(value)) {
          for (const v of value) qs.append(p.name, String(v));
        } else {
          qs.set(p.name, String(value));
        }
      } else if (p.required) {
        throw new Error(`Missing required query parameter: ${p.name}`);
      }
    }
    const queryString = qs.toString();
    if (queryString) {
      url += (url.includes('?') ? '&' : '?') + queryString;
    }

    // Body — check if any file params exist
    const fileParams = params.filter((p) => p.in === 'file');
    const bodyParams = params.filter((p) => p.in === 'body');
    let body = undefined;
    let isFormData = false;

    if (fileParams.length > 0) {
      // Multipart form-data when file params present
      isFormData = true;
      const formData = new FormData();

      // Append file fields
      for (const p of fileParams) {
        const value = args[p.name];
        if (value === undefined) {
          if (p.required) throw new Error(`Missing required file parameter: ${p.name}`);
          continue;
        }
        const { blob, filename } = this._parseFileValue(value, p.schema);
        formData.append(p.name, blob, filename);
      }

      // Append other body params as regular form fields
      for (const p of bodyParams) {
        const value = args[p.name];
        if (value !== undefined) {
          formData.append(p.name, typeof value === 'object' ? JSON.stringify(value) : String(value));
        } else if (p.required) {
          throw new Error(`Missing required body parameter: ${p.name}`);
        }
      }

      body = formData;
    } else if (bodyParams.length > 0) {
      // Regular JSON body
      if (bodyParams.length === 1 && bodyParams[0].name === 'body') {
        body = args.body;
      } else {
        body = {};
        for (const p of bodyParams) {
          if (args[p.name] !== undefined) body[p.name] = args[p.name];
        }
      }
    }

    // Headers
    const headers = {};
    const contentType = api.response?.content_type || 'application/json';
    if (body !== undefined && !isFormData) headers['Content-Type'] = contentType;
    headers['Accept'] = contentType;

    for (const p of params.filter((p) => p.in === 'header')) {
      if (args[p.name] !== undefined) {
        headers[p.name] = String(args[p.name]);
      }
    }

    return {
      url,
      method: api.endpoint.method,
      headers,
      body: body === undefined ? undefined
        : isFormData ? body  // FormData — fetch handles boundary automatically
        : JSON.stringify(body),
    };
  }

  /**
   * Parse a file argument value into { blob, filename }.
   * Accepts:
   *   - base64 string
   *   - { data: 'base64...', filename?: 'file.png', content_type?: 'image/png' }
   */
  _parseFileValue(value, schema = {}) {
    const defaultName = schema?.filename || 'file';
    const defaultType = schema?.content_type || 'application/octet-stream';

    // Object with base64 data: { data: '...', filename: 'x.png', content_type: 'image/png' }
    if (value && typeof value === 'object' && value.data) {
      const bytes = Buffer.from(value.data, 'base64');
      return {
        blob: new Blob([bytes], { type: value.content_type || defaultType }),
        filename: value.filename || defaultName,
      };
    }

    // Plain base64 string
    if (typeof value === 'string') {
      const bytes = Buffer.from(value, 'base64');
      return {
        blob: new Blob([bytes], { type: defaultType }),
        filename: defaultName,
      };
    }

    throw new Error(`Invalid file value: expected base64 string or { data, filename, content_type } object`);
  }

  /**
   * Inject upstream authentication headers.
   */
  _applyAuth(headers, auth) {
    if (!auth || auth.type === 'none') return;

    const config = auth.config || {};

    switch (auth.type) {
      case 'bearer':
        if (config.token) {
          headers['Authorization'] = `Bearer ${config.token}`;
        }
        break;

      case 'api_key':
        if (config.header_name && config.value) {
          headers[config.header_name] = config.value;
        }
        break;

      case 'basic':
        if (config.username) {
          const creds = Buffer.from(`${config.username}:${config.password || ''}`).toString('base64');
          headers['Authorization'] = `Basic ${creds}`;
        }
        break;

      case 'custom_header':
        if (config.header_name && config.header_value) {
          headers[config.header_name] = config.header_value;
        }
        break;
    }
  }

  /**
   * Send the HTTP request using built-in fetch.
   */
  async _sendRequest({ url, method, headers, body }, timeout = 30000) {
    const res = await fetch(url, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(timeout),
      redirect: 'follow',
    });

    let responseBody;
    const ct = res.headers.get('content-type') || '';

    if (ct.includes('application/json') || ct.includes('text/json')) {
      responseBody = await res.json();
    } else {
      responseBody = await res.text();
    }

    return {
      statusCode: res.status,
      headers: Object.fromEntries(res.headers.entries()),
      body: responseBody,
    };
  }

  /**
   * Map HTTP response to MCP content format.
   */
  _mapResponse(statusCode, body, responseMapping = {}) {
    // Error path
    if (statusCode >= 400) {
      const errorMap = responseMapping.error_mapping?.[String(statusCode)]
        || responseMapping.error_mapping?.default
        || { message: `Upstream error: ${statusCode}` };

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            error: errorMap.message,
            upstream_status: statusCode,
            upstream_body: body,
          }),
        }],
        isError: true,
      };
    }

    // Success path — extract payload if configured
    let payload = body;
    if (responseMapping.extract) {
      payload = extractPath(body, responseMapping.extract);
    }

    return {
      content: [{
        type: 'text',
        text: typeof payload === 'string' ? payload : JSON.stringify(payload),
      }],
    };
  }

  /**
   * Handle execution errors.
   */
  _handleError(err, responseMapping = {}) {
    const defaultMapping = responseMapping.error_mapping?.default;

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          error: defaultMapping?.message || err.message,
          error_type: err.name,
        }),
      }],
      isError: true,
    };
  }
}

/**
 * Simple JSONPath-like extractor.
 * Supports: $.field, $.field.sub, $.field[0], $.field[*]
 */
function extractPath(obj, path) {
  if (!path || path === '$') return obj;

  // Remove leading "$." or "$"
  const cleaned = path.replace(/^\$\.?/, '');
  if (!cleaned) return obj;

  const segments = cleaned.split(/[\.\[\]]+/).filter(Boolean);
  let current = obj;

  for (const seg of segments) {
    if (current == null) return undefined;

    if (seg === '*') {
      // Wildcard — return all elements if array
      if (Array.isArray(current)) return current;
      if (typeof current === 'object') return Object.values(current);
      return current;
    }

    // Numeric index
    if (/^\d+$/.test(seg)) {
      current = current[parseInt(seg, 10)];
    } else {
      current = current[seg];
    }
  }

  return current;
}
