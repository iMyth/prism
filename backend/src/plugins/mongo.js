import fp from 'fastify-plugin';
import { MongoClient } from 'mongodb';

const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 2000;

async function connectWithRetry(client, log) {
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      await client.connect();
      log.info('MongoDB connected');
      return;
    } catch (err) {
      if (attempt === MAX_RETRIES) {
        log.error({ err }, `MongoDB connection failed after ${MAX_RETRIES} attempts`);
        throw err;
      }
      log.warn(`MongoDB connection attempt ${attempt}/${MAX_RETRIES} failed: ${err.message}, retrying in ${RETRY_DELAY_MS}ms...`);
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    }
  }
}

export default fp(async (fastify, opts) => {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017';
  const client = new MongoClient(uri, {
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
  });

  client.on('error', (err) => {
    fastify.log.error({ err }, 'MongoDB client error');
  });

  client.on('topologyDescriptionChanged', (event) => {
    const { previousDescription, newDescription } = event;
    if (previousDescription.type !== newDescription.type) {
      fastify.log.info(`MongoDB topology changed: ${previousDescription.type} -> ${newDescription.type}`);
    }
  });

  await connectWithRetry(client, fastify.log);
  const db = client.db(process.env.MONGO_DB || 'ai_gateway');

  fastify.decorate('mongo', db);
  fastify.addHook('onClose', async () => {
    await client.close();
  });
}, { name: 'mongo' });
