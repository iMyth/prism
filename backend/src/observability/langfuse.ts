/**
 * OpenTelemetry + Langfuse observability setup.
 *
 * Initializes the OTel SDK with a LangfuseExporter so that
 * Vercel AI SDK traces (streamText/generateText) are automatically
 * sent to Langfuse for observability.
 *
 * Must be imported BEFORE any AI SDK calls — typically at the top of boot.js.
 *
 * Env vars:
 *   LANGFUSE_PUBLIC_KEY  — Langfuse project public key
 *   LANGFUSE_SECRET_KEY  — Langfuse project secret key
 *   LANGFUSE_HOST        — Langfuse instance URL (default: https://cloud.langfuse.com)
 *   ENABLE_LANGFUSE      — set to "true" to enable (default: false)
 */
import { NodeSDK } from '@opentelemetry/sdk-node';
import { SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { LangfuseExporter } from 'langfuse-vercel';

let sdk: NodeSDK | null = null;

export function initObservability(): boolean {
  if (process.env.ENABLE_LANGFUSE !== 'true') {
    console.log('[Langfuse] disabled (set ENABLE_LANGFUSE=true to enable)');
    return false;
  }

  const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
  const secretKey = process.env.LANGFUSE_SECRET_KEY;

  if (!publicKey || !secretKey) {
    console.warn('[Langfuse] ENABLE_LANGFUSE=true but LANGFUSE_PUBLIC_KEY/LANGFUSE_SECRET_KEY not set — skipping');
    return false;
  }

  const exporter = new LangfuseExporter({
    publicKey,
    secretKey,
    baseUrl: process.env.LANGFUSE_HOST || 'https://cloud.langfuse.com',
  });

  sdk = new NodeSDK({
    spanProcessors: [new SimpleSpanProcessor(exporter)],
  });

  sdk.start();

  // Graceful shutdown
  process.on('SIGTERM', () => {
    sdk?.shutdown().catch(() => {});
  });
  process.on('SIGINT', () => {
    sdk?.shutdown().catch(() => {});
  });

  console.log(`[Langfuse] initialized — exporting to ${process.env.LANGFUSE_HOST || 'https://cloud.langfuse.com'}`);
  return true;
}
