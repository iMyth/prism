import { describe, it, expect } from 'vitest';
import { parseYaml } from '../yaml-parser.js';

describe('parseYaml', () => {
  describe('scalar values', () => {
    it('parses string values', () => {
      const result = parseYaml('name: hello');
      expect(result.name).toBe('hello');
    });

    it('parses quoted strings (single and double)', () => {
      expect(parseYaml('a: "hello world"').a).toBe('hello world');
      expect(parseYaml("b: 'single quoted'").b).toBe('single quoted');
    });

    it('parses integer numbers', () => {
      const result = parseYaml('count: 42');
      expect(result.count).toBe(42);
    });

    it('parses float numbers', () => {
      const result = parseYaml('price: 9.99');
      expect(result.price).toBe(9.99);
    });

    it('parses negative numbers', () => {
      const result = parseYaml('offset: -5');
      expect(result.offset).toBe(-5);
    });

    it('parses boolean true', () => {
      expect(parseYaml('enabled: true').enabled).toBe(true);
    });

    it('parses boolean false', () => {
      expect(parseYaml('enabled: false').enabled).toBe(false);
    });

    it('parses null (~, null, empty)', () => {
      expect(parseYaml('a: ~').a).toBeNull();
      expect(parseYaml('b: null').b).toBeNull();
    });
  });

  describe('arrays', () => {
    it('parses simple array (- item)', () => {
      const yaml = `items:
  - apple
  - banana
  - cherry`;
      const result = parseYaml(yaml);
      expect(result.items).toEqual(['apple', 'banana', 'cherry']);
    });

    it('parses array of objects (- name: foo)', () => {
      const yaml = `people:
  - name: Alice
  - name: Bob`;
      const result = parseYaml(yaml);
      expect(result.people).toHaveLength(2);
      expect(result.people[0].name).toBe('Alice');
      expect(result.people[1].name).toBe('Bob');
    });
  });

  describe('objects', () => {
    it('parses flat key-value object', () => {
      const yaml = `name: test
version: 1
enabled: true`;
      const result = parseYaml(yaml);
      expect(result).toEqual({ name: 'test', version: 1, enabled: true });
    });

    it('parses nested objects via indentation', () => {
      const yaml = `server:
  host: localhost
  port: 3000`;
      const result = parseYaml(yaml);
      expect(result.server.host).toBe('localhost');
      expect(result.server.port).toBe(3000);
    });
  });

  describe('inline structures', () => {
    it('parses inline JSON object', () => {
      const result = parseYaml('config: {"a": 1, "b": "two"}');
      expect(result.config).toEqual({ a: 1, b: 'two' });
    });

    it('parses inline JSON array', () => {
      const result = parseYaml('tags: [1, 2, 3]');
      expect(result.tags).toEqual([1, 2, 3]);
    });
  });

  describe('edge cases', () => {
    it('skips empty lines', () => {
      const yaml = `a: 1

b: 2

c: 3`;
      const result = parseYaml(yaml);
      expect(result).toEqual({ a: 1, b: 2, c: 3 });
    });

    it('skips comment lines (# ...)', () => {
      const yaml = `# This is a comment
name: test
# Another comment
version: 1`;
      const result = parseYaml(yaml);
      expect(result).toEqual({ name: 'test', version: 1 });
    });

    it('strips trailing comments', () => {
      const yaml = `name: test # this is the name`;
      const result = parseYaml(yaml);
      expect(result.name).toBe('test');
    });
  });
});
