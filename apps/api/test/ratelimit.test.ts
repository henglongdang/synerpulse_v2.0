import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { loadConfig } from '../src/config';
import { type Database } from '../src/db/client';
import { DEMO_EMAIL_DOMAIN, DEMO_PASSWORD } from '@synerpulse/shared';
import { deps, setDeps } from '../src/lib/deps';
import { createMemoryEmail } from '../src/services/email';
import { createMemoryStorage } from '../src/services/storage';
import { createApp } from '../src/app';
import { resetDemo } from '../src/modules/demo/service';
import { openTestDatabase, ORIGIN } from './helpers';

const post = (url: string, body: object) => request(app).post(url).set('X-Requested-With', 'synerpulse').set('Origin', ORIGIN).send(body);

// Rate limiting is disabled in the other suites; this one runs the app with it switched on.
let app: Express;
let database: Database;
beforeAll(async () => {
  const config = loadConfig({ NODE_ENV: 'test', APP_ORIGIN: ORIGIN, RATE_LIMIT_ENABLED: 'true' } as NodeJS.ProcessEnv);
  database = await openTestDatabase();
  await database.migrate();
  setDeps({ db: database.db, config, email: createMemoryEmail(), storage: createMemoryStorage() });
  app = createApp();
});
afterAll(() => database.close());

describe('rate limiting', () => {
  it('locks out repeated failed sign-ins for one account with 429', async () => {
    const attempt = () =>
      request(app).post('/api/auth/login').set('X-Requested-With', 'synerpulse').set('Origin', ORIGIN).send({ email: 'victim@example.test', password: 'wrong-password' });
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await attempt()).status);
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
    const res = await attempt();
    expect(res.body.error.code).toBe('rate_limited');
    expect(res.headers['ratelimit-policy'] ?? res.headers['ratelimit']).toBeDefined();
  });

  it('keys credential limits per target email, so other accounts still work', async () => {
    const res = await request(app).post('/api/auth/login').set('X-Requested-With', 'synerpulse').set('Origin', ORIGIN).send({ email: 'someone-else@example.test', password: 'x' });
    expect(res.status).toBe(401);
  });

  it('never counts successful sign-ins (S4-7)', async () => {
    const reg = await post('/api/auth/register', { name: 'Frequent', email: 'frequent@example.test', password: 'correct horse battery' });
    expect(reg.status).toBe(201);
    const statuses: number[] = [];
    for (let i = 0; i < 15; i++) statuses.push((await post('/api/auth/login', { email: 'frequent@example.test', password: 'correct horse battery' })).status);
    expect(statuses.every((s) => s === 200)).toBe(true);
  });
});

describe('rate limiting with the public demo on', () => {
  beforeAll(async () => {
    setDeps({ db: database.db, config: { ...deps().config, demoMode: true }, email: createMemoryEmail(), storage: createMemoryStorage() });
    await resetDemo(database.db, 'America/Los_Angeles');
  });

  it('offers one demo sign-in per role, all of which work', async () => {
    // A fresh app: routes read the configuration captured when the app is created.
    const res = await request(createApp()).get('/api/demo');
    expect(res.body.enabled).toBe(true);
    expect(res.body.accounts.map((a: { role: string }) => a.role)).toEqual(['owner', 'admin', 'contributor', 'viewer']);
    expect(res.body.email).toBe(res.body.accounts[0].email); // kept for older clients
    for (const a of res.body.accounts as { email: string; summary: string }[]) {
      expect(a.summary.length).toBeGreaterThan(10);
      expect((await post('/api/auth/login', { email: a.email, password: res.body.password })).status).toBe(200);
    }
  });

  it('lets many visitors on one network open the demo (15 sign-ins in a row)', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 15; i++) statuses.push((await post('/api/auth/login', { email: `merriwyn@${DEMO_EMAIL_DOMAIN}`, password: DEMO_PASSWORD })).status);
    expect(statuses.every((s) => s === 200)).toBe(true);
  });

  it('does not let wrong demo passwords lock the demo either', async () => {
    for (let i = 0; i < 11; i++) expect((await post('/api/auth/login', { email: `MARY@${DEMO_EMAIL_DOMAIN}`, password: 'wrong-password' })).status).toBe(401);
    expect((await post('/api/auth/login', { email: `merriwyn@${DEMO_EMAIL_DOMAIN}`, password: DEMO_PASSWORD })).status).toBe(200);
  });

  it('still limits real accounts', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await post('/api/auth/login', { email: 'victim-2@example.test', password: 'wrong-password' })).status);
    expect(statuses[10]).toBe(429);
  });
});
