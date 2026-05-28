/**
 * DashScope provider — wraps @ai-sdk/openai with DashScope's
 * OpenAI-compatible endpoint.
 *
 * DashScope exposes /compatible-mode/v1 which is OpenAI-compatible,
 * but does NOT support the new Responses API — only Chat Completions.
 * We use provider.chat() to force the Chat Completions endpoint.
 */
import { createOpenAI } from '@ai-sdk/openai';

const DASHSCOPE_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1';

export interface DashScopeOptions {
  apiKey: string;
  baseURL?: string;
}

/**
 * Create a DashScope provider instance.
 * Usage:
 *   const provider = createDashScope({ apiKey: 'sk-xxx' });
 *   const model = provider('qwen-turbo');
 */
export function createDashScope(options: DashScopeOptions) {
  const provider = createOpenAI({
    apiKey: options.apiKey,
    baseURL: options.baseURL ?? DASHSCOPE_BASE_URL,
  });

  // Return a wrapper that uses .chat() (Chat Completions API) instead of
  // the default Responses API, which DashScope doesn't support.
  return (modelName: string): any => provider.chat(modelName);
}
