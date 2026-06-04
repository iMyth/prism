import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { buildInputSchema } from '../schema-builder.js';

describe('buildInputSchema', () => {
  it('returns empty object schema for no parameters', () => {
    const result = buildInputSchema();
    expect(result).toEqual({ type: 'object', properties: {} });
  });

  it('returns empty object schema for empty array', () => {
    const result = buildInputSchema([]);
    expect(result).toEqual({ type: 'object', properties: {} });
  });

  it('builds properties from parameter array', () => {
    const params = [
      { name: 'query', in: 'query', schema: { type: 'string' } },
      { name: 'limit', in: 'query', schema: { type: 'integer' } },
    ];
    const result = buildInputSchema(params);
    expect(result.type).toBe('object');
    expect(result.properties.query).toEqual({ type: 'string' });
    expect(result.properties.limit).toEqual({ type: 'integer' });
  });

  it('includes description from parameter', () => {
    const params = [
      { name: 'q', in: 'query', description: 'Search query', schema: { type: 'string' } },
    ];
    const result = buildInputSchema(params);
    expect(result.properties.q.description).toBe('Search query');
    expect(result.properties.q.type).toBe('string');
  });

  it('marks required parameters in "required" array', () => {
    const params = [
      { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
      { name: 'format', in: 'query', required: false, schema: { type: 'string' } },
    ];
    const result = buildInputSchema(params);
    expect(result.required).toEqual(['id']);
  });

  it('omits "required" key when no params are required', () => {
    const params = [
      { name: 'format', in: 'query', schema: { type: 'string' } },
    ];
    const result = buildInputSchema(params);
    expect(result.required).toBeUndefined();
  });

  it('merges schema from parameter.schema', () => {
    const params = [
      { name: 'count', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
    ];
    const result = buildInputSchema(params);
    expect(result.properties.count).toEqual({ type: 'integer', minimum: 1, maximum: 100 });
  });

  it('handles parameter with no schema (defaults to string type)', () => {
    const params = [
      { name: 'data', in: 'body' },
    ];
    const result = buildInputSchema(params);
    expect(result.properties.data).toEqual({ type: 'string' });
  });

  it('handles mix of required and optional parameters', () => {
    const params = [
      { name: 'a', required: true, schema: { type: 'string' } },
      { name: 'b', required: false, schema: { type: 'number' } },
      { name: 'c', required: true, schema: { type: 'boolean' } },
    ];
    const result = buildInputSchema(params);
    expect(result.required).toEqual(['a', 'c']);
    expect(Object.keys(result.properties)).toEqual(['a', 'b', 'c']);
  });
});
