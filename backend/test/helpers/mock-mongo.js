/**
 * Mock MongoDB Db and Collection with in-memory storage.
 */
import { vi } from 'vitest';

let idCounter = 0;

function generateId() {
  return `mock_id_${++idCounter}`;
}

function createMockCollection(name) {
  const docs = [];

  const col = {
    _name: name,
    _docs: docs,

    createIndex: vi.fn(async () => 'ok'),

    insertOne: vi.fn(async (doc) => {
      const _id = doc._id || generateId();
      doc._id = _id; // real MongoDB mutates the input doc
      const inserted = { ...doc, _id };
      docs.push(inserted);
      return { insertedId: _id, acknowledged: true };
    }),

    findOne: vi.fn(async (filter = {}) => {
      return docs.find((d) => matchFilter(d, filter)) || null;
    }),

    find: vi.fn((filter = {}) => {
      let result = docs.filter((d) => matchFilter(d, filter));
      const chain = {
        sort: vi.fn(() => chain),
        skip: vi.fn((n) => { result = result.slice(n); return chain; }),
        limit: vi.fn((n) => { result = result.slice(0, n); return chain; }),
        toArray: vi.fn(async () => [...result]),
      };
      return chain;
    }),

    updateOne: vi.fn(async (filter, update, opts = {}) => {
      const idx = docs.findIndex((d) => matchFilter(d, filter));
      if (idx >= 0) {
        if (update.$set) Object.assign(docs[idx], update.$set);
        return { modifiedCount: 1, matchedCount: 1 };
      }
      if (opts.upsert) {
        const _id = generateId();
        const doc = { _id, ...filter };
        if (update.$set) Object.assign(doc, update.$set);
        if (update.$setOnInsert) Object.assign(doc, update.$setOnInsert);
        docs.push(doc);
        return { modifiedCount: 0, upsertedId: _id, matchedCount: 0 };
      }
      return { modifiedCount: 0, matchedCount: 0 };
    }),

    deleteOne: vi.fn(async (filter) => {
      const idx = docs.findIndex((d) => matchFilter(d, filter));
      if (idx >= 0) {
        docs.splice(idx, 1);
        return { deletedCount: 1 };
      }
      return { deletedCount: 0 };
    }),

    countDocuments: vi.fn(async (filter = {}) => {
      return docs.filter((d) => matchFilter(d, filter)).length;
    }),
  };

  return col;
}

function matchFilter(doc, filter) {
  for (const [key, value] of Object.entries(filter)) {
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      // Handle operators like $gte, $lte
      for (const [op, opVal] of Object.entries(value)) {
        if (op === '$gte' && !(doc[key] >= opVal)) return false;
        if (op === '$lte' && !(doc[key] <= opVal)) return false;
      }
    } else {
      if (doc[key] !== value) return false;
    }
  }
  return true;
}

export function createMockMongo() {
  const collections = new Map();

  const db = {
    collection: vi.fn((name) => {
      if (!collections.has(name)) {
        collections.set(name, createMockCollection(name));
      }
      return collections.get(name);
    }),
  };

  return { db, collections };
}
