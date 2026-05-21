import path from 'path';
import { fileURLToPath } from 'url';
import AutoLoad from '@fastify/autoload';
import FastifyCors from '@fastify/cors';
import FastifySensible from '@fastify/sensible';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default async function app(fastify, opts) {
  fastify.register(FastifyCors, { origin: true });
  fastify.register(FastifySensible);

  fastify.register(AutoLoad, {
    dir: path.join(__dirname, 'plugins'),
  });

  fastify.register(AutoLoad, {
    dir: path.join(__dirname, 'routes'),
  });
}
