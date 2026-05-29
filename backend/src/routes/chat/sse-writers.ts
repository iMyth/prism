import type { ServerResponse } from 'http';

/**
 * Build OpenAI-compatible non-streaming response.
 */
export function buildNonStreamingResponse(params: {
  id: string;
  model: string;
  text: string;
  usage: { inputTokens: number; outputTokens: number };
}) {
  return {
    id: params.id,
    object: 'chat.completion' as const,
    created: Math.floor(Date.now() / 1000),
    model: params.model,
    choices: [
      {
        index: 0,
        message: { role: 'assistant', content: params.text },
        finish_reason: 'stop',
      },
    ],
    usage: {
      prompt_tokens: params.usage.inputTokens ?? 0,
      completion_tokens: params.usage.outputTokens ?? 0,
      total_tokens: (params.usage.inputTokens ?? 0) + (params.usage.outputTokens ?? 0),
    },
  };
}

/**
 * Write an OpenAI-format SSE text chunk.
 */
export function writeSSEChunk(raw: ServerResponse, id: string, model: string, chunk: string) {
  const data = JSON.stringify({
    id,
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{ index: 0, delta: { content: chunk }, finish_reason: null }],
  });
  raw.write(`data: ${data}\n\n`);
}

/**
 * Write an OpenAI-format SSE finish event.
 */
export function writeSSEFinish(
  raw: ServerResponse,
  id: string,
  model: string,
  usage?: { inputTokens: number; outputTokens: number },
) {
  const finishData: any = {
    id,
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
  };
  if (usage) {
    finishData.usage = {
      prompt_tokens: usage.inputTokens ?? 0,
      completion_tokens: usage.outputTokens ?? 0,
      total_tokens: (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0),
    };
  }
  raw.write(`data: ${JSON.stringify(finishData)}\n\n`);
  raw.write('data: [DONE]\n\n');
}
