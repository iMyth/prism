Enterprise AI Infrastructure: Specification Document
Code-Name: Project Iris-Gateway
Target Runtime: Node.js 22+ (TypeScript)
Core Stack: @ai-sdk/provider-utils, @modelcontextprotocol/sdk, fastify
1. System Overview & Architecture
Project Iris-Gateway is a unified, secure, and self-describing enterprise AI API proxy layer. It avoids third-party managed infrastructure, shifting logic to an embedded Node.js pipeline.
High-Level Blueprint
[Internal Consumers] 
       │
       ▼ (HTTPS / OpenAI SDK)
┌────────────────────────────────────────────────────────────────────────┐
│ IRIS-GATEWAY (Node.js / Fastify Core)                                  │
│                                                                        │
│ ┌──────────────────────────┐      ┌──────────────────────────────────┐ │
│ │  Auth & Rate Limiter     │ ◄───►│ Key-Pool & Quota DB              │ │
│ └────────────┬─────────────┘      └──────────────────────────────────┘ │
│              │                                                         │
│              ▼                                                         │
│ ┌──────────────────────────┐      ┌──────────────────────────────────┐ │
│ │  DLP Ingress Filter      │ ◄───►│ Local DLP Sidecar (Qwen2.5-3B)   │ │
│ └────────────┬─────────────┘      └──────────────────────────────────┘ │
│              │                                                         │
│              ▼ (Vercel AI SDK Core Execution Pipeline)                  │
│ ┌──────────────────────────┐                                           │
│ │  Agent Orchestrator      │ ◄───► [Dynamic MCP Tool discovery Router] │
│ └────────────┬─────────────┘                      ▲                    │
│              │                                    │ (MCP Protocol)     │
└──────────────┼────────────────────────────────────┼────────────────────┘
               ▼ (Upstream Forwarding)              │
    [External Providers (DeepSeek/Anthropic)] ──────┘ [Internal Business API]

Key Architectural Decisions
1. No External SaaS Dependencies: The gateway runs on internal infrastructure.
2. Embedded Logic over Service Mesh: Standardizing on Node.js using Vercel's Open Source ai ecosystem as an orchestration framework, skipping decoupled proxies like One API to remove unnecessary network hops.
3. Data Protection First: Data Loss Prevention (DLP) occurs before any payload touches the orchestration engine or out-of-network pipelines.
2. Technical Specifications & Components
Component A: The Protocol Adapter & Ingress Layer
• Protocol Target: 100% compliance with POST /v1/chat/completions schema.
• Stream Handling: Server-Sent Events (SSE) stream pass-through.
• Multi-Tenant Tracking: Ingress hooks extract X-Company-Tenant-ID or JWT payloads and bind them to the asynchronous execution context via AsyncLocalStorage.
Component B: Pre-Flight DLP Pipeline (Safety Gate)
Every user prompt passes through a two-tiered interceptor inside a custom implementation of wrapLanguageModel.
// Architectural Rule: No prompt touches external APIs before passing this gate.
export interface DlpResult {
  isSafe: boolean;
  reason?: string;
  maskedPrompt: string;
}

• Tier 1 (Regex/Aho-Corasick): High-speed scanning for strict patterns (e.g., matching corporate SSH keys, database credentials, specific identity formats).
• Tier 2 (Semantic LLM Probe): Asynchronous micro-call to a locally hosted Qwen2.5-3B-Instruct model. The prompt is wrapped in a strict system instruction returning a binary evaluation or risk vector.
Component C: The Dynamic MCP Tool Registry & Schema Factory
Instead of hardcoding tools, Iris-Gateway features an automated Tooling Engine that converts internal OpenAPI endpoints into operational Model Context Protocol (MCP) handlers.
1. Discovery Loop: On boot, the gateway parses registered Swagger/OpenAPI endpoints.
2. Schema Translation: Converts JSON-Schema definitions derived from Swagger directly into zod runtime validation objects.
3. Execution Routing: When the orchestrator selects a tool, the invocation wraps into an out-of-band JSON-RPC message over the internal MCP transport layer back to the targeted internal service.
3. Data Flow & Execution Lifecycles
Complete Chat Request Lifecycle
1. Ingress: Internal Client issues a standard chat block via OpenAI SDK to Iris-Gateway.
2. Context Binding: Gateway processes Auth tokens and sets up the resource tracking metrics.
3. DLP Inspection: Prompt text is sanitized via local Sidecar model. If violation triggers, pipeline immediately faults out with a 403-SecurityViolation JSON format message without billing upstream providers.
4. Resolution Loop (Agentic Flow): • Prompt enters Vercel AI SDK streamText mechanism. • Model requests internal resource lookup -> Triggers registered MCP Client handler -> Fetches internal business data -> Appends to context.
5. Egress Tracking: When onFinish() executes, the accumulated usage metrics (promptTokens, completionTokens) are decoupled from the response object and batched into the storage collector.
4. UI Capabilities & Client Integration Specs
To enable Zero-Glue-Code Remote Tool UI generation, the gateway outputs metadata mappings natively understood by client UI structures.
The Self-Describing Tool Protocol
When an Agent decides to trigger an action requiring user-confirmation or interaction, it pauses and yields the precise toolCalls specification downstream.
{
  "id": "call_mcp_confirm_transfer_01",
  "type": "function",
  "function": {
    "name": "corporate_transfer_tool",
    "arguments": {
      "target_account": "ACC-99812",
      "amount": 50000,
      "currency": "USD"
    }
  },
  "meta": {
    "requires_explicit_user_interaction": true,
    "ui_schema_hint": "form-dialog"
  }
}

UI Execution Pattern
Clients consume this payload and map the schema fields natively using utility suites like react-jsonschema-form. The layout dynamically builds inputs matching the target contract specifications. Once confirmed, the structure fires back the exact execution feedback into the active system loop.
5. Claude Code Implementation Blueprints
Claude: Use these code templates as structural anchors for the system implementation.
Interface Definition: The Core Gateway Interceptor
import { Experimental_LanguageModelV1Middleware, wrapLanguageModel } from 'ai';

export const createSecurityMiddleware = (dlpEndpoint: string): Experimental_LanguageModelV1Middleware => {
  return {
    wrapGenerateText: async ({ params, model }) => {
      const sanitized = await callLocalDlpProcessor(dlpEndpoint, params.prompt);
      if (!sanitized.isSafe) {
        throw new Error(`Security Exception: Inbound payload violated DLP policies. Reason: ${sanitized.reason}`);
      }
      params.prompt = sanitized.maskedPrompt;
      return model.doGenerateText(params);
    },
    wrapStreamText: async ({ params, model }) => {
      const sanitized = await callLocalDlpProcessor(dlpEndpoint, params.prompt);
      if (!sanitized.isSafe) {
        throw new Error(`Security Exception: Inbound payload violated DLP policies. Reason: ${sanitized.reason}`);
      }
      params.prompt = sanitized.maskedPrompt;
      return model.doStreamText(params);
    }
  };
};

Telemetry & Accounting Interceptor
import { streamText } from 'ai';

// Inside the Fastify request route controller
async function handleChatCompletions(request, reply) {
  const tenantId = request.headers['x-company-tenant-id'];

  const result = await streamText({
    model: wrapLanguageModel({ model: selectedUpstreamModel, middleware: securityMiddleware }),
    messages: request.body.messages,
    tools: currentMcpRegistry.getActiveToolsForTenant(tenantId),
    onFinish: async ({ usage }) => {
      // Async emission to persistence architecture - No blockage to client streaming latency
      await metricsStore.logTokenUsage({
        tenantId,
        model: request.body.model,
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        timestamp: new Date()
      });
    }
  });

  return reply.send(result.toAIStreamResponse());
}

6. Verification & Validation Metrics
Claude, ensure your generated codebase tests meet these specific runtime standards:
• Latency Overhead Check: The pre-flight local DLP execution layer overhead must stay under 80\text{ms} when evaluated against a standard 200-token verification prompt array.
• Schema Integrity Validation: The OpenAPI-to-Zod adapter must handle deep object trees, nested structural configurations, and dynamic string enumeration declarations without dropping validation constraints.
• Token Isolation Validation: Confirm via isolated test suites that usage telemetry logs accurately link back to the originating consumer key payload under simulated multi-tenant traffic conditions.