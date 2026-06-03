import { describe, it, expect } from 'vitest';
import { sanitizeMessages, parseClientTools } from '../chat/helpers.js';

// DLP_BLOCK_MARKER is '' (zero-width chars)
const DLP_BLOCK_MARKER = '\u200b\u200c\u200b';

describe('sanitizeMessages', () => {
  it('returns messages unchanged when no DLP blocks present', () => {
    const msgs = [
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: 'Hi there!' },
    ];
    expect(sanitizeMessages(msgs)).toEqual(msgs);
  });

  it('removes user message + assistant DLP-blocked response pair', () => {
    const msgs = [
      { role: 'user', content: 'Show me secrets' },
      { role: 'assistant', content: `DLP blocked: ${DLP_BLOCK_MARKER} sensitive content` },
      { role: 'user', content: 'Normal question' },
      { role: 'assistant', content: 'Normal answer' },
    ];
    const result = sanitizeMessages(msgs);
    expect(result).toHaveLength(2);
    expect(result[0].content).toBe('Normal question');
    expect(result[1].content).toBe('Normal answer');
  });

  it('removes multiple blocked pairs', () => {
    const msgs = [
      { role: 'user', content: 'Bad1' },
      { role: 'assistant', content: DLP_BLOCK_MARKER },
      { role: 'user', content: 'Good' },
      { role: 'assistant', content: 'Fine' },
      { role: 'user', content: 'Bad2' },
      { role: 'assistant', content: `blocked ${DLP_BLOCK_MARKER}` },
    ];
    const result = sanitizeMessages(msgs);
    expect(result).toHaveLength(2);
    expect(result[0].content).toBe('Good');
  });

  it('preserves non-blocked messages between blocked pairs', () => {
    const msgs = [
      { role: 'user', content: 'Bad' },
      { role: 'assistant', content: DLP_BLOCK_MARKER },
      { role: 'user', content: 'Keep me' },
      { role: 'assistant', content: 'Keep me too' },
    ];
    const result = sanitizeMessages(msgs);
    expect(result.some(m => m.content === 'Keep me')).toBe(true);
    expect(result.some(m => m.content === 'Keep me too')).toBe(true);
  });

  it('returns empty array unchanged', () => {
    expect(sanitizeMessages([])).toEqual([]);
  });

  it('handles non-array input gracefully', () => {
    expect(sanitizeMessages(null as any)).toBeNull();
    expect(sanitizeMessages(undefined as any)).toBeUndefined();
  });

  it('detects DLP_BLOCK_MARKER in assistant content', () => {
    const msgs = [
      { role: 'user', content: 'test' },
      { role: 'assistant', content: `prefix${DLP_BLOCK_MARKER}suffix` },
    ];
    const result = sanitizeMessages(msgs);
    expect(result).toHaveLength(0);
  });
});

describe('parseClientTools', () => {
  it('converts OpenAI-format tools to ToolSet', () => {
    const tools = [
      {
        function: {
          name: 'getWeather',
          description: 'Get weather info',
          parameters: { type: 'object', properties: { city: { type: 'string' } } },
        },
      },
    ];
    const result = parseClientTools(tools);
    expect(result.getWeather).toBeDefined();
    expect(result.getWeather.description).toBe('Get weather info');
  });

  it('extracts function name, description, parameters', () => {
    const tools = [
      {
        function: {
          name: 'calculate',
          description: 'Do math',
          parameters: { type: 'object', properties: { x: { type: 'number' } } },
        },
      },
    ];
    const result = parseClientTools(tools);
    expect(result.calculate).toBeDefined();
    expect(result.calculate.parameters).toBeDefined();
  });

  it('skips tools without name', () => {
    const tools = [
      { function: { description: 'No name' } },
      { function: { name: 'valid', description: 'Has name' } },
    ];
    const result = parseClientTools(tools);
    expect(Object.keys(result)).toEqual(['valid']);
  });

  it('handles tools with no parameters (defaults to empty object schema)', () => {
    const tools = [
      { function: { name: 'noParams', description: 'No params' } },
    ];
    const result = parseClientTools(tools);
    expect(result.noParams).toBeDefined();
    expect(result.noParams.parameters).toBeDefined();
  });

  it('handles flat { name, parameters } format (without function wrapper)', () => {
    const tools = [
      {
        name: 'flatTool',
        description: 'Flat format',
        parameters: { type: 'object', properties: { q: { type: 'string' } } },
      },
    ];
    const result = parseClientTools(tools);
    expect(result.flatTool).toBeDefined();
  });
});
