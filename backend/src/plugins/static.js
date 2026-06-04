/**
 * Static file serving — serves frontend dist/ in production.
 *
 * In production, frontend is built and copied into backend's public/ directory.
 * Fastify serves it as static files with SPA fallback (index.html for unknown routes).
 */
import fp from 'fastify-plugin';
import { resolve, join } from 'path';
import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import { fileURLToPath } from 'url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

export default fp(async (fastify) => {
  // Static dir: backend/public (populated during Docker build)
  const publicDir = resolve(__dirname, '../../public');

  if (!existsSync(publicDir)) {
    fastify.log.info('[Static] No public/ directory found, skipping static file serving');
    return;
  }

  const indexHtml = join(publicDir, 'index.html');
  if (!existsSync(indexHtml)) {
    fastify.log.warn('[Static] public/ exists but no index.html found');
    return;
  }

  // Register @fastify/static
  const FastifyStatic = await import('@fastify/static');
  await fastify.register(FastifyStatic.default, {
    root: publicDir,
    prefix: '/',
    decorateReply: false,
    // Don't interfere with API routes
    wildcard: false,
  });

  // SPA fallback: any GET that doesn't match /api/ or /v1/ and has no file extension → index.html
  fastify.setNotFoundHandler(async (request, reply) => {
    // Only handle GET requests for HTML pages (not API 404s)
    if (request.method !== 'GET') {
      return reply.code(404).send({ error: 'Not found' });
    }

    // API routes should return JSON 404
    if (request.url.startsWith('/api/') || request.url.startsWith('/v1/')) {
      return reply.code(404).send({ error: 'Not found' });
    }

    // Serve index.html for SPA routing
    const html = await readFile(indexHtml, 'utf-8');
    return reply.type('text/html').send(html);
  });

  fastify.log.info(`[Static] Serving frontend from ${publicDir}`);
});
