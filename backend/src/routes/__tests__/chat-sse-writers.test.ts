import { describe, it, expect, vi } from 'vitest';
import { buildNonStreamingResponse, writeSSEChunk, writeSSEFinish } from '../chat/sse-writers.js';

describe('buildNonStreamingResponse', () => {
  it('returns OpenAI-compatible chat.completion object', () => {
    const result = buildNonStreamingResponse({
      id: 'chatcmpl-123',
      model: 'gpt-4',
      text: 'Hello!',
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    expect(result.object).toBe('chat.completion');
    expect(result.id).toBe('chatcmpl-123');
    expect(result.model).toBe('gpt-4');
  });

  it('includes correct id, model, choices structure', () => {
    const result = buildNonStreamingResponse({
      id: 'test-id',
      model: 'test-model',
      text: 'response text',
      usage: { inputTokens: 1, outputTokens: 2 },
    });
    expect(result.choices).toHaveLength(1);
    expect(result.choices[0].index).toBe(0);
    expect(result.choices[0].message.role).toBe('assistant');
    expect(result.choices[0].message.content).toBe('response text');
  });

  it('calculates total_tokens from input + output', () => {
    const result = buildNonStreamingResponse({
      id: 'x', model: 'x', text: '',
      usage: { inputTokens: 100, outputTokens: 50 },
    });
    expect(result.usage.total_tokens).toBe(150);
    expect(result.usage.prompt_tokens).toBe(100);
    expect(result.usage.completion_tokens).toBe(50);
  });

  it('handles zero usage gracefully', () => {
    const result = buildNonStreamingResponse({
      id: 'x', model: 'x', text: '',
      usage: { inputTokens: 0, outputTokens: 0 },
    });
    expect(result.usage.total_tokens).toBe(0);
  });

  it('sets finish_reason to "stop"', () => {
    const result = buildNonStreamingResponse({
      id: 'x', model: 'x', text: 'hi',
      usage: { inputTokens: 1, outputTokens: 1 },
    });
    expect(result.choices[0].finish_reason).toBe('stop');
  });
});

describe('writeSSEChunk', () => {
  it('writes data: {json}\\n\\n to raw response', () => {
    const raw = { write: vi.fn() };
    writeSSEChunk(raw as any, 'id1', 'model1', 'Hello');
    expect(raw.write).toHaveBeenCalledOnce();
    const written = raw.write.mock.calls[0][0];
    expect(written).toMatch(/^data: .*\n\n$/);
  });

  it('includes correct chunk structure (delta.content)', () => {
    const raw = { write: vi.fn() };
    writeSSEChunk(raw as any, 'id1', 'model1', 'chunk text');
    const json = JSON.parse(raw.write.mock.calls[0][0].replace('data: ', '').trim());
    expect(json.object).toBe('chat.completion.chunk');
    expect(json.choices[0].delta.content).toBe('chunk text');
    expect(json.id).toBe('id1');
    expect(json.model).toBe('model1');
  });

  it('sets finish_reason to null in chunks', () => {
    const raw = { write: vi.fn() };
    writeSSEChunk(raw as any, 'id1', 'model1', 'x');
    const json = JSON.parse(raw.write.mock.calls[0][0].replace('data: ', '').trim());
    expect(json.choices[0].finish_reason).toBeNull();
  });
});

describe('writeSSEFinish', () => {
  it('writes finish chunk + [DONE] sentinel', () => {
    const raw = { write: vi.fn() };
    writeSSEFinish(raw as any, 'id1', 'model1');
    expect(raw.write).toHaveBeenCalledTimes(2);
    expect(raw.write.mock.calls[1][0]).toBe('data: [DONE]\n\n');
  });

  it('includes usage when provided', () => {
    const raw = { write: vi.fn() };
    writeSSEFinish(raw as any, 'id1', 'model1', { inputTokens: 10, outputTokens: 5 });
    const json = JSON.parse(raw.write.mock.calls[0][0].replace('data: ', '').trim());
    expect(json.usage).toBeDefined();
    expect(json.usage.total_tokens).toBe(15);
  });

  it('omits usage when not provided', () => {
    const raw = { write: vi.fn() };
    writeSSEFinish(raw as any, 'id1', 'model1');
    const json = JSON.parse(raw.write.mock.calls[0][0].replace('data: ', '').trim());
    expect(json.usage).toBeUndefined();
  });
});
