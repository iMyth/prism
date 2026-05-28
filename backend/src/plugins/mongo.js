import fp from 'fastify-plugin';
import { MongoClient } from 'mongodb';

export default fp(async (fastify, opts) => {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017';
  const client = new MongoClient(uri);

  await client.connect();
  const db = client.db(process.env.MONGO_DB || 'ai_gateway');

  fastify.decorate('mongo', db);
  fastify.addHook('onClose', async () => {
    await client.close();
  });
}, { name: 'mongo' });
