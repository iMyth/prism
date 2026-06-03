import { describe, it, expect, vi } from 'vitest';
import { ToolEngine } from '../tool-engine.js';
import { createMockFastify } from '../../../test/helpers/mock-fastify.js';

describe('ToolEngine', () => {
  let engine;

  beforeEach(() => {
    const fastify = createMockFastify();
    engine = new ToolEngine(fastify);
  });

  describe('extractOperations', () => {
    const extractOps = (spec) => (engine as any).extractOperations(spec);

    it('extracts GET operation from OpenAPI paths', () => {
      const spec = {
        paths: {
          '/users': {
            get: { operationId: 'listUsers', summary: 'List users' },
          },
        },
      };
      const ops = extractOps(spec);
      expect(ops).toHaveLength(1);
      expect(ops[0].operationId).toBe('listUsers');
      expect(ops[0].method).toBe('GET');
      expect(ops[0].path).toBe('/users');
    });

    it('extracts POST operation with requestBody', () => {
      const spec = {
        paths: {
          '/items': {
            post: {
              operationId: 'createItem',
              requestBody: {
                content: { 'application/json': { schema: { type: 'object' } } },
              },
            },
          },
        },
      };
      const ops = extractOps(spec);
      expect(ops[0].requestBody).toBeDefined();
    });

    it('extracts multiple methods from same path', () => {
      const spec = {
        paths: {
          '/users/{id}': {
            get: { operationId: 'getUser' },
            put: { operationId: 'updateUser' },
            delete: { operationId: 'deleteUser' },
          },
        },
      };
      const ops = extractOps(spec);
      expect(ops).toHaveLength(3);
    });

    it('merges path-level and operation-level parameters', () => {
      const spec = {
        paths: {
          '/users/{id}': {
            parameters: [{ name: 'id', in: 'path', required: true }],
            get: {
              operationId: 'getUser',
              parameters: [{ name: 'include', in: 'query' }],
            },
          },
        },
      };
      const ops = extractOps(spec);
      expect(ops[0].parameters).toHaveLength(2);
    });

    it('generates operationId from method+path when not specified', () => {
      const spec = {
        paths: {
          '/api/v2/items': {
            get: { summary: 'List items' },
          },
        },
      };
      const ops = extractOps(spec);
      expect(ops[0].operationId).toMatch(/get_/);
    });

    it('returns empty array for spec with no paths', () => {
      expect(extractOps({})).toEqual([]);
      expect(extractOps({ paths: {} })).toEqual([]);
    });
  });

  describe('extractBaseUrl', () => {
    const extractBase = (spec) => (engine as any).extractBaseUrl(spec);

    it('returns first server URL (OpenAPI 3.0)', () => {
      expect(extractBase({ servers: [{ url: 'https://api.example.com' }] }))
        .toBe('https://api.example.com');
    });

    it('builds URL from host+basePath+schemes (Swagger 2.0)', () => {
      const spec = { host: 'api.example.com', basePath: '/v1', schemes: ['https'] };
      expect(extractBase(spec)).toBe('https://api.example.com/v1');
    });

    it('returns http://localhost when no servers defined', () => {
      expect(extractBase({})).toBe('http://localhost');
    });
  });

  describe('buildZodSchema', () => {
    const buildSchema = (op) => (engine as any).buildZodSchema(op);

    it('creates Zod object schema from path parameters', () => {
      const op = {
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
      };
      const schema = buildSchema(op);
      const result = schema.parse({ id: '123' });
      expect(result.id).toBe('123');
    });

    it('marks required parameters', () => {
      const op = {
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
      };
      const schema = buildSchema(op);
      expect(() => schema.parse({})).toThrow();
    });

    it('makes non-required parameters optional when mixed with required', () => {
      const op = {
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'format', in: 'query', required: false, schema: { type: 'string' } },
        ],
      };
      const schema = buildSchema(op);
      const result = schema.parse({ id: '123' });
      expect(result.id).toBe('123');
      expect(result.format).toBeUndefined();
    });

    it('merges requestBody properties into schema', () => {
      const op = {
        parameters: [],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  age: { type: 'number' },
                },
                required: ['name'],
              },
            },
          },
        },
      };
      const schema = buildSchema(op);
      const result = schema.parse({ name: 'Alice' });
      expect(result.name).toBe('Alice');
    });

    it('wraps non-object body schema as "body" property', () => {
      const op = {
        parameters: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { type: 'string' },
            },
          },
        },
      };
      const schema = buildSchema(op);
      expect(() => schema.parse({})).toThrow(); // body is required
    });
  });

  describe('jsonSchemaToZodManual', () => {
    const convert = (schema) => (engine as any).jsonSchemaToZodManual(schema);

    it('converts string type with enum', () => {
      const schema = convert({ type: 'string', enum: ['a', 'b', 'c'] });
      expect(schema.parse('a')).toBe('a');
      expect(() => schema.parse('d')).toThrow();
    });

    it('converts string type with minLength/maxLength/pattern', () => {
      const schema = convert({ type: 'string', minLength: 2, maxLength: 10 });
      expect(schema.parse('hello')).toBe('hello');
      expect(() => schema.parse('a')).toThrow();
    });

    it('converts number/integer type with min/max', () => {
      const schema = convert({ type: 'integer', minimum: 1, maximum: 100 });
      expect(schema.parse(50)).toBe(50);
      expect(() => schema.parse(0)).toThrow();
      expect(() => schema.parse(101)).toThrow();
    });

    it('converts boolean type', () => {
      const schema = convert({ type: 'boolean' });
      expect(schema.parse(true)).toBe(true);
      expect(() => schema.parse('yes')).toThrow();
    });

    it('converts array type with items', () => {
      const schema = convert({ type: 'array', items: { type: 'string' } });
      expect(schema.parse(['a', 'b'])).toEqual(['a', 'b']);
    });

    it('converts object type with properties and required', () => {
      const schema = convert({
        type: 'object',
        properties: {
          name: { type: 'string' },
          age: { type: 'number' },
        },
        required: ['name'],
      });
      expect(schema.parse({ name: 'Alice' })).toEqual({ name: 'Alice' });
    });

    it('returns z.any() for unknown type', () => {
      const schema = convert({ type: 'unknown' });
      expect(schema.parse('anything')).toBe('anything');
      expect(schema.parse(42)).toBe(42);
    });
  });

  describe('applyAuth', () => {
    const applyAuth = (headers, auth) => (engine as any).applyAuth(headers, auth);

    it('sets Bearer token', () => {
      const headers = {};
      applyAuth(headers, { type: 'bearer', config: { token: 'abc' } });
      expect(headers['Authorization']).toBe('Bearer abc');
    });

    it('sets API key header', () => {
      const headers = {};
      applyAuth(headers, { type: 'api_key', config: { headerName: 'X-Key', apiKey: 'key123' } });
      expect(headers['X-Key']).toBe('key123');
    });

    it('sets Basic auth header', () => {
      const headers = {};
      applyAuth(headers, { type: 'basic', config: { username: 'user', password: 'pass' } });
      expect(headers['Authorization']).toMatch(/^Basic /);
    });

    it('does nothing for "none" type', () => {
      const headers = {};
      applyAuth(headers, { type: 'none', config: {} });
      expect(Object.keys(headers)).toHaveLength(0);
    });
  });

  describe('hasTool', () => {
    it('returns false when tool does not exist', () => {
      expect(engine.hasTool('nonexistent')).toBe(false);
    });
  });
});
