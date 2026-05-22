// Test: verify token stats recording for both streaming and non-streaming requests
import { createServer } from 'node:http';
import Fastify from 'fastify';
import FastifyRedis from './src/plugins/redis.js';
import chatRoutes from './src/routes/chat.js';
import TokenStatsService from './src/services/token-stats.js';

const MOCK_PORT = 3456;
let mockUpstream;

function startMockUpstream() {
  return new Promise((resolve) => {
    mockUpstream = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => body += chunk);
      req.on('end', () => {
        const parsed = JSON.parse(body || '{}');
        const isStream = parsed.stream === true;

        if (isStream) {
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          res.write('data: {"id":"1","object":"chat.completion.chunk","choices":[{"delta":{"role":"assistant"},"index":0}]}\n\n');
          res.write('data: {"id":"1","object":"chat.completion.chunk","choices":[{"delta":{"content":"Hello"},"index":0}]}\n\n');
          res.write('data: {"id":"1","object":"chat.completion.chunk","choices":[],"usage":{"prompt_tokens":10,"completion_tokens":5,"total_tokens":15}}\n\n');
          res.end();
        } else {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            id: 'test-123',
            object: 'chat.completion',
            choices: [{ message: { role: 'assistant', content: 'Hello' } }],
            usage: { prompt_tokens: 20, completion_tokens: 30, total_tokens: 50 },
          }));
        }
      });
    });
    mockUpstream.listen(MOCK_PORT, () => {
      console.log(`Mock upstream on :${MOCK_PORT}`);
      resolve();
    });
  });
}

async function createTestApp() {
  const fastify = Fastify({ logger: false });
  fastify.register(FastifyRedis);
  fastify.decorate('authenticate', async (req) => { req.user = { id: 'test-user' }; });
  fastify.register(chatRoutes);
  process.env.MODEL_UPSTREAM = `http://localhost:${MOCK_PORT}`;
  process.env.MODEL_API_KEY = 'test-key';
  await fastify.ready();
  return fastify;
}

async function testNonStreaming(fastify) {
  console.log('\n=== Test 1: Non-streaming token recording ===');

  const res = await fastify.inject({
    method: 'POST',
    url: '/v1/chat/completions',
    payload: { model: 'qwen-turbo', messages: [{ role: 'user', content: 'hi' }] },
  });

  console.log('Response status:', res.statusCode);
  const body = res.json();
  console.log('Response usage:', body.usage);

  const svc = new TokenStatsService(fastify);
  const userStats = await svc.getUserStats('test-user');
  console.log('User stats:', JSON.stringify(userStats));

  const ok = userStats.prompt >= 20 && userStats.completion >= 30;
  console.log(ok ? 'PASS' : 'FAIL', `— prompt=${userStats.prompt} (expected>=20), completion=${userStats.completion} (expected>=30)`);
  return ok;
}

async function testStreaming() {
  console.log('\n=== Test 2: Streaming token recording ===');

  // Need a real listening server for streaming (raw socket write)
  const fastify = await createTestApp();
  const address = await fastify.listen({ port: 0 });
  const port = fastify.server.address().port;
  console.log(`Test server on :${port}`);

  const http = await import('node:http');

  await new Promise((resolve, reject) => {
    const req = http.request(`http://localhost:${port}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    }, (res) => {
      let data = '';
      res.on('data', () => {}); // drain
      res.on('end', () => {
        console.log('Streaming response ended, length:', data.length);
        resolve();
      });
    });
    req.on('error', reject);
    req.write(JSON.stringify({ model: 'qwen-turbo', messages: [{ role: 'user', content: 'hi' }], stream: true }));
    req.end();
  });

  const svc = new TokenStatsService(fastify);
  const userStats = await svc.getUserStats('test-user');
  console.log('User stats after streaming:', JSON.stringify(userStats));

  // Should have accumulated non-stream (50) + stream (15) = 65
  const ok = userStats.total >= 65;
  console.log(ok ? 'PASS' : 'FAIL', `— total=${userStats.total} (expected>=65)`);

  await fastify.close();
  return ok;
}

async function main() {
  await startMockUpstream();

  // Non-streaming test: use inject
  const fastify1 = await createTestApp();
  const r1 = await testNonStreaming(fastify1);
  await fastify1.close();

  // Streaming test: needs real server
  const r2 = await testStreaming();

  mockUpstream.close();

  console.log('\n=== Summary ===');
  console.log(`Non-streaming: ${r1 ? 'PASS' : 'FAIL'}`);
  console.log(`Streaming:     ${r2 ? 'PASS' : 'FAIL'}`);
  process.exit(r1 && r2 ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
