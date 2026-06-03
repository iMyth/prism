/**
 * Mock Redis client with in-memory storage.
 * Supports: get/set/del/incr/expire/ttl/scan/hIncrBy/hGetAll/multi/sendCommand
 */
export function createMockRedis() {
  const store = new Map();
  const ttls = new Map();

  const mock = {
    _store: store,
    _ttls: ttls,

    get: vi.fn(async (key) => store.get(key) ?? null),
    set: vi.fn(async (key, value, ...args) => {
      store.set(key, value);
      // Handle 'EX ttl' pattern
      const exIdx = args.indexOf('EX');
      if (exIdx !== -1 && args[exIdx + 1]) {
        ttls.set(key, args[exIdx + 1]);
      }
      return 'OK';
    }),
    del: vi.fn(async (key) => {
      const existed = store.has(key);
      store.delete(key);
      ttls.delete(key);
      return existed ? 1 : 0;
    }),
    incr: vi.fn(async (key) => {
      const val = parseInt(store.get(key) || '0', 10) + 1;
      store.set(key, String(val));
      return val;
    }),
    expire: vi.fn(async () => 1),
    ttl: vi.fn(async (key) => ttls.get(key) ?? -1),
    scan: vi.fn(async (_cursor, opts = {}) => {
      const match = opts.MATCH || '*';
      const re = new RegExp('^' + match.replace(/\*/g, '.*') + '$');
      const keys = [...store.keys()].filter((k) => re.test(k));
      return { cursor: 0, keys };
    }),
    hIncrBy: vi.fn(async (key, field, val) => {
      if (!store.has(key)) store.set(key, {});
      const hash = store.get(key);
      hash[field] = (parseInt(hash[field] || '0', 10) + val);
      return hash[field];
    }),
    hGetAll: vi.fn(async (key) => {
      const hash = store.get(key);
      if (!hash || typeof hash !== 'object') return {};
      // Return string values like real Redis
      const result = {};
      for (const [k, v] of Object.entries(hash)) {
        result[k] = String(v);
      }
      return result;
    }),
    multi: vi.fn(() => {
      const results = [];
      const chain = {
        incr: vi.fn((key) => {
          results.push(() => mock.incr(key));
          return chain;
        }),
        expire: vi.fn((...args) => {
          results.push(() => mock.expire(...args));
          return chain;
        }),
        hIncrBy: vi.fn((...args) => {
          results.push(() => mock.hIncrBy(...args));
          return chain;
        }),
        exec: vi.fn(async () => Promise.all(results.map((fn) => fn()))),
      };
      return chain;
    }),
    sendCommand: vi.fn(async () => 'OK'),
  };

  return mock;
}
