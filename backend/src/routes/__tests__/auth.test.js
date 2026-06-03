import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { buildTestApp } from '../../../test/helpers/test-app.js';
import authRoutes from '../auth.js';

describe('POST /api/auth/login', () => {
  let app;

  beforeEach(async () => {
    vi.stubEnv('ADMIN_USERNAME', 'admin');
    vi.stubEnv('ADMIN_PASSWORD', 'secret123');
    app = await buildTestApp(authRoutes);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await app.close();
  });

  it('returns apiKey on valid credentials', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'secret123' },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.apiKey).toBeDefined();
    expect(body.apiKey).toMatch(/^sk_/);
    expect(body.expires_in).toBe(86400);
  });

  it('returns 500 when ADMIN_USERNAME not configured', async () => {
    vi.stubEnv('ADMIN_USERNAME', '');
    vi.stubEnv('ADMIN_PASSWORD', '');

    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'secret123' },
    });

    expect(res.statusCode).toBe(500);
    expect(res.json().error).toBe('Authentication not configured');
  });

  it('returns 401 on wrong password', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'wrong' },
    });

    expect(res.statusCode).toBe(401);
    expect(res.json().error).toBe('Invalid credentials');
  });

  it('returns 401 on wrong username', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'wrong', password: 'secret123' },
    });

    expect(res.statusCode).toBe(401);
    expect(res.json().error).toBe('Invalid credentials');
  });

  it('increments failed attempt counter', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'wrong' },
    });

    const val = app.redis._store.get('auth:attempts:127.0.0.1');
    expect(val).toBe('1');

    await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'wrong' },
    });

    const val2 = app.redis._store.get('auth:attempts:127.0.0.1');
    expect(val2).toBe('2');
  });

  it('locks out IP after 5 failed attempts (returns 429)', async () => {
    for (let i = 0; i < 5; i++) {
      await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'admin', password: 'wrong' },
      });
    }

    // 6th attempt should be locked out
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'secret123' },
    });

    expect(res.statusCode).toBe(429);
    expect(res.json().error).toMatch(/Too many failed attempts/);
  });

  it('resets attempt counter on successful login', async () => {
    // 3 failed attempts
    for (let i = 0; i < 3; i++) {
      await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'admin', password: 'wrong' },
      });
    }

    expect(app.redis._store.get('auth:attempts:127.0.0.1')).toBe('3');

    // Successful login
    await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'secret123' },
    });

    // Counter should be cleared
    expect(app.redis._store.has('auth:attempts:127.0.0.1')).toBe(false);
  });

  it('stores session in Redis with 24h TTL', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'secret123' },
    });

    const { apiKey } = res.json();
    const stored = app.redis._store.get(`api_key:${apiKey}`);
    expect(stored).toBeDefined();

    const user = JSON.parse(stored);
    expect(user.id).toBe('admin');
    expect(user.roles).toContain('admin');
    expect(user.type).toBe('session');

    const ttl = app.redis._ttls.get(`api_key:${apiKey}`);
    expect(ttl).toBe(86400);
  });
});
