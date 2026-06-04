import { z } from 'zod';
import type { ToolSet } from 'ai';
import type { FastifyInstance } from 'fastify';
import { DLP_BLOCK_MARKER } from '../../middleware/dlp-interceptor.js';

/**
 * Convert legacy YAML-registered tools (from apiRegistry) into AI SDK
 * ToolSet format so the LLM can auto-invoke them via tool calling.
 */
export function legacyToolsToToolSet(
  fastify: FastifyInstance,
  userScopes: string[],
  userRoles: string[],
): ToolSet {
  const registry = fastify.apiRegistry;
  const executor = fastify.apiExecutor;
  if (!registry || !executor) return {};

  const result: Record<string, any> = {};
  const hasAll = userScopes.includes('*');

  for (const [name, api] of registry.apis) {
    if (!hasAll && !userScopes.includes(name) && !userScopes.includes(`${(api as any).namespace || 'default'}.*`)) continue;

    const def = api as any;
    const ns = def.namespace || 'default';
    const qualifiedName = ns === 'default' ? name : `${ns}.${name}`;

    let zodSchema: z.ZodType<any>;
    try {
      zodSchema = z.fromJSONSchema(def.input_schema || { type: 'object', properties: {} });
    } catch {
      zodSchema = z.record(z.string(), z.any());
    }

    result[qualifiedName] = {
      description: def.description || `Legacy tool: ${qualifiedName}`,
      parameters: zodSchema,
      execute: async (args: any) => {
        return executor.execute(name, args, {
          id: 'system',
          roles: userRoles,
          scopes: { apis: userScopes },
        });
      },
    };
  }

  return result as ToolSet;
}

/**
 * Convert OpenAI-format client tools to AI SDK ToolSet (without execute).
 * Tools without execute cause the model to stop and return tool_calls to the client.
 */
export function parseClientTools(clientTools: any[]): ToolSet {
  const result: Record<string, any> = {};
  for (const t of clientTools) {
    const fn = t.function || t;
    if (!fn.name) continue;
    let zodSchema: z.ZodType<any>;
    try {
      zodSchema = z.fromJSONSchema(fn.parameters || { type: 'object', properties: {} });
    } catch {
      zodSchema = z.record(z.string(), z.any());
    }
    result[fn.name] = {
      description: fn.description || `Client tool: ${fn.name}`,
      parameters: zodSchema,
    };
  }
  return result as ToolSet;
}

/**
 * Clean chat history: remove DLP-blocked user messages + paired warnings.
 */
export function sanitizeMessages(messages: any[]): any[] {
  if (!Array.isArray(messages) || messages.length === 0) return messages;

  const blocked = new Set<number>();
  for (let i = 0; i < messages.length - 1; i++) {
    if (
      messages[i].role === 'user' &&
      messages[i + 1].role === 'assistant' &&
      messages[i + 1].content?.includes(DLP_BLOCK_MARKER)
    ) {
      blocked.add(i);
      blocked.add(i + 1);
    }
  }
  return blocked.size ? messages.filter((_: any, i: number) => !blocked.has(i)) : messages;
}

/**
 * Save chat session to MongoDB (fire-and-forget, non-blocking).
 */
export function saveChatSession(
  fastify: FastifyInstance,
  { sessionId, user, model, messages }: { sessionId: string; user: string; model: string; messages: any[] },
) {
  const col = fastify.mongo.collection('chat_history');
  const title = messages.find((m: any) => m.role === 'user')?.content?.slice(0, 50) || 'Untitled';
  const now = new Date();

  col
    .updateOne(
      { session_id: sessionId },
      {
        $set: { model, messages, message_count: messages.length, updated_at: now },
        $setOnInsert: { user, title, created_at: now },
      },
      { upsert: true },
    )
    .catch((err: Error) => fastify.log.error(`[ChatHistory] save failed: ${err.message}`));
}
