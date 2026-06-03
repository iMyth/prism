import path from 'path';
import { fileURLToPath } from 'url';
import AutoLoad from '@fastify/autoload';
import FastifyCors from '@fastify/cors';
import FastifySensible from '@fastify/sensible';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default async function app(fastify, opts) {
  // CORS: use CORS_ORIGINS env var (comma-separated) or default to localhost
  const corsOrigins = process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',').map((s) => s.trim())
    : ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:5173'];

  fastify.register(FastifyCors, {
    origin: corsOrigins,
    credentials: true,
  });
  fastify.register(FastifySensible);

  fastify.register(AutoLoad, {
    dir: path.join(__dirname, 'plugins'),
  });

  fastify.register(AutoLoad, {
    dir: path.join(__dirname, 'routes'),
    ignoreFilter: (path) => path.includes('__tests__'),
  });
}
