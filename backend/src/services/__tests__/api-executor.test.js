import { describe, it, expect, vi } from 'vitest';
import ApiExecutorService from '../api-executor.js';
import { createMockFastify } from '../../../test/helpers/mock-fastify.js';

describe('ApiExecutorService', () => {
  let svc;

  beforeEach(() => {
    const fastify = createMockFastify();
    svc = new ApiExecutorService(fastify);
  });

  describe('extractPath (via _mapResponse)', () => {
    it('returns full object for path "$"', () => {
      const result = svc._mapResponse(200, { data: { items: [1, 2] } }, { extract: '$' });
      expect(JSON.parse(result.content[0].text)).toEqual({ data: { items: [1, 2] } });
    });

    it('extracts nested field: $.data.result', () => {
      const body = { data: { result: 'found it' } };
      const result = svc._mapResponse(200, body, { extract: '$.data.result' });
      expect(result.content[0].text).toBe('found it');
    });

    it('extracts array index: $.items[0]', () => {
      const body = { items: ['first', 'second'] };
      const result = svc._mapResponse(200, body, { extract: '$.items[0]' });
      expect(result.content[0].text).toBe('first');
    });

    it('extracts wildcard: $.items[*]', () => {
      const body = { items: [1, 2, 3] };
      const result = svc._mapResponse(200, body, { extract: '$.items[*]' });
      expect(JSON.parse(result.content[0].text)).toEqual([1, 2, 3]);
    });

    it('returns undefined for nonexistent path', () => {
      const body = { data: {} };
      const result = svc._mapResponse(200, body, { extract: '$.data.missing' });
      expect(result.content[0].text).toBeUndefined();
    });

    it('handles null intermediate values gracefully', () => {
      const body = { data: null };
      const result = svc._mapResponse(200, body, { extract: '$.data.nested' });
      expect(result.content[0].text).toBeUndefined();
    });
  });

  describe('_buildRequest', () => {
    it('builds GET URL with query parameters', () => {
      const api = {
        endpoint: { url: 'https://api.example.com/search', method: 'GET', timeout: 30000 },
        parameters: [{ name: 'q', in: 'query', required: false }],
      };
      const req = svc._buildRequest(api, { q: 'test' });
      expect(req.url).toContain('q=test');
      expect(req.method).toBe('GET');
    });

    it('substitutes path parameters: /users/{id} → /users/42', () => {
      const api = {
        endpoint: { url: 'https://api.example.com/users/{id}', method: 'GET', timeout: 30000 },
        parameters: [{ name: 'id', in: 'path', required: true }],
      };
      const req = svc._buildRequest(api, { id: '42' });
      expect(req.url).toBe('https://api.example.com/users/42');
    });

    it('throws on missing required path parameter', () => {
      const api = {
        endpoint: { url: 'https://api.example.com/users/{id}', method: 'GET', timeout: 30000 },
        parameters: [{ name: 'id', in: 'path', required: true }],
      };
      expect(() => svc._buildRequest(api, {})).toThrow('Missing required path parameter: id');
    });

    it('throws on missing required query parameter', () => {
      const api = {
        endpoint: { url: 'https://api.example.com/search', method: 'GET', timeout: 30000 },
        parameters: [{ name: 'q', in: 'query', required: true }],
      };
      expect(() => svc._buildRequest(api, {})).toThrow('Missing required query parameter: q');
    });

    it('handles array query parameters (multi-value)', () => {
      const api = {
        endpoint: { url: 'https://api.example.com/search', method: 'GET', timeout: 30000 },
        parameters: [{ name: 'tags', in: 'query', required: false }],
      };
      const req = svc._buildRequest(api, { tags: ['a', 'b'] });
      expect(req.url).toContain('tags=a');
      expect(req.url).toContain('tags=b');
    });

    it('builds POST body from body parameters', () => {
      const api = {
        endpoint: { url: 'https://api.example.com/data', method: 'POST', timeout: 30000 },
        parameters: [
          { name: 'name', in: 'body', required: true },
          { name: 'age', in: 'body', required: false },
        ],
      };
      const req = svc._buildRequest(api, { name: 'Alice', age: 30 });
      const body = JSON.parse(req.body);
      expect(body.name).toBe('Alice');
      expect(body.age).toBe(30);
    });

    it('handles single "body" parameter as direct body', () => {
      const api = {
        endpoint: { url: 'https://api.example.com/data', method: 'POST', timeout: 30000 },
        parameters: [{ name: 'body', in: 'body', required: true }],
      };
      const req = svc._buildRequest(api, { body: { custom: 'data' } });
      expect(JSON.parse(req.body)).toEqual({ custom: 'data' });
    });

    it('auto-prepends https:// to bare URLs', () => {
      const api = {
        endpoint: { url: 'api.example.com/test', method: 'GET', timeout: 30000 },
        parameters: [],
      };
      const req = svc._buildRequest(api, {});
      expect(req.url).toBe('https://api.example.com/test');
    });

    it('sets Content-Type and Accept headers', () => {
      const api = {
        endpoint: { url: 'https://api.example.com/test', method: 'POST', timeout: 30000 },
        parameters: [{ name: 'body', in: 'body', required: true }],
        response: { content_type: 'application/json' },
      };
      const req = svc._buildRequest(api, { body: {} });
      expect(req.headers['Content-Type']).toBe('application/json');
      expect(req.headers['Accept']).toBe('application/json');
    });

    it('includes header parameters', () => {
      const api = {
        endpoint: { url: 'https://api.example.com/test', method: 'GET', timeout: 30000 },
        parameters: [{ name: 'X-Custom', in: 'header', required: false }],
      };
      const req = svc._buildRequest(api, { 'X-Custom': 'my-value' });
      expect(req.headers['X-Custom']).toBe('my-value');
    });
  });

  describe('_applyAuth', () => {
    it('sets Bearer token header', () => {
      const headers = {};
      svc._applyAuth(headers, { type: 'bearer', config: { token: 'my-token' } });
      expect(headers['Authorization']).toBe('Bearer my-token');
    });

    it('sets API key custom header', () => {
      const headers = {};
      svc._applyAuth(headers, { type: 'api_key', config: { header_name: 'X-API-Key', value: 'key123' } });
      expect(headers['X-API-Key']).toBe('key123');
    });

    it('sets Basic auth header (base64 encoded)', () => {
      const headers = {};
      svc._applyAuth(headers, { type: 'basic', config: { username: 'user', password: 'pass' } });
      const expected = 'Basic ' + Buffer.from('user:pass').toString('base64');
      expect(headers['Authorization']).toBe(expected);
    });

    it('sets custom_header auth', () => {
      const headers = {};
      svc._applyAuth(headers, { type: 'custom_header', config: { header_name: 'X-Tenant', header_value: 'abc' } });
      expect(headers['X-Tenant']).toBe('abc');
    });

    it('does nothing for auth type "none"', () => {
      const headers = {};
      svc._applyAuth(headers, { type: 'none', config: {} });
      expect(Object.keys(headers)).toHaveLength(0);
    });

    it('does nothing for undefined auth', () => {
      const headers = {};
      svc._applyAuth(headers, null);
      expect(Object.keys(headers)).toHaveLength(0);
    });
  });

  describe('_mapResponse', () => {
    it('returns error for status >= 400', () => {
      const result = svc._mapResponse(500, 'Internal Server Error', {});
      expect(result.isError).toBe(true);
      const parsed = JSON.parse(result.content[0].text);
      expect(parsed.upstream_status).toBe(500);
    });

    it('uses error_mapping for specific status codes', () => {
      const mapping = { error_mapping: { '404': { message: 'Not found' } } };
      const result = svc._mapResponse(404, {}, mapping);
      const parsed = JSON.parse(result.content[0].text);
      expect(parsed.error).toBe('Not found');
    });

    it('falls back to error_mapping.default', () => {
      const mapping = { error_mapping: { default: { message: 'Default error' } } };
      const result = svc._mapResponse(503, {}, mapping);
      const parsed = JSON.parse(result.content[0].text);
      expect(parsed.error).toBe('Default error');
    });

    it('stringifies non-string payloads', () => {
      const result = svc._mapResponse(200, { key: 'value' }, {});
      expect(result.content[0].text).toBe('{"key":"value"}');
    });

    it('returns string payloads as-is', () => {
      const result = svc._mapResponse(200, 'plain text', {});
      expect(result.content[0].text).toBe('plain text');
    });
  });

  describe('_handleError', () => {
    it('returns error content with error message', () => {
      const err = new Error('Connection refused');
      const result = svc._handleError(err);
      const parsed = JSON.parse(result.content[0].text);
      expect(parsed.error).toBe('Connection refused');
      expect(parsed.error_type).toBe('Error');
      expect(result.isError).toBe(true);
    });

    it('uses default error_mapping if available', () => {
      const err = new Error('timeout');
      const mapping = { error_mapping: { default: { message: 'Custom error message' } } };
      const result = svc._handleError(err, mapping);
      const parsed = JSON.parse(result.content[0].text);
      expect(parsed.error).toBe('Custom error message');
    });
  });

  describe('_summarizeArgs', () => {
    it('truncates args over 500 chars', () => {
      const bigArgs = { data: 'x'.repeat(600) };
      const result = svc._summarizeArgs(bigArgs);
      expect(result.length).toBe(500);
      expect(result.endsWith('...')).toBe(true);
    });

    it('returns "[unserializable]" for circular objects', () => {
      const obj = {};
      obj.self = obj;
      const result = svc._summarizeArgs(obj);
      expect(result).toBe('[unserializable]');
    });

    it('returns full string for small args', () => {
      const result = svc._summarizeArgs({ a: 1 });
      expect(result).toBe('{"a":1}');
    });
  });

  describe('_parseFileValue', () => {
    it('parses base64 string into Blob', () => {
      const base64 = Buffer.from('hello').toString('base64');
      const result = svc._parseFileValue(base64);
      expect(result.blob).toBeInstanceOf(Blob);
      expect(result.filename).toBe('file');
    });

    it('parses { data, filename, content_type } object', () => {
      const value = {
        data: Buffer.from('test').toString('base64'),
        filename: 'test.png',
        content_type: 'image/png',
      };
      const result = svc._parseFileValue(value);
      expect(result.blob).toBeInstanceOf(Blob);
      expect(result.blob.type).toBe('image/png');
      expect(result.filename).toBe('test.png');
    });

    it('throws for invalid file value', () => {
      expect(() => svc._parseFileValue(12345)).toThrow('Invalid file value');
    });
  });
});
