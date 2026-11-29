import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { loadConfig } from '../src/config';
import { type Database } from '../src/db/client';
import { setDeps } from '../src/lib/deps';
import { createMemoryEmail } from '../src/services/email';
import { createMemoryStorage } from '../src/services/storage';
import { createApp, ORIGIN_PLACEHOLDER } from '../src/app';
import { openTestDatabase } from './helpers';

// The single-origin production setup: the API also serves the built web app (WEB_DIST_DIR).
const PUBLIC_ORIGIN = 'https://synerpulse.example.test';
let app: Express;
let database: Database;
let dist: string;

beforeAll(async () => {
  dist = fs.mkdtempSync(path.join(os.tmpdir(), 'synerpulse-dist-'));
  fs.writeFileSync(
    path.join(dist, 'index.html'),
    `<!doctype html><html><head><meta property="og:image" content="${ORIGIN_PLACEHOLDER}/og-image.png" /></head><body><div id="root"></div></body></html>`,
  );
  fs.writeFileSync(path.join(dist, 'robots.txt'), 'User-agent: *\nDisallow: /api/\n');
  fs.mkdirSync(path.join(dist, 'assets'));
  fs.writeFileSync(path.join(dist, 'assets', 'index-abc123.js'), 'console.log(1)');
  const config = loadConfig({ NODE_ENV: 'test', APP_ORIGIN: PUBLIC_ORIGIN, WEB_DIST_DIR: dist } as NodeJS.ProcessEnv);
  database = await openTestDatabase();
  await database.migrate();
  setDeps({ db: database.db, config, email: createMemoryEmail(), storage: createMemoryStorage() });
  app = createApp();
});
afterAll(async () => {
  await database.close();
  fs.rmSync(dist, { recursive: true, force: true });
});

describe('serving the web app', () => {
  it.each(['/', '/ledger', '/invite/abcDEF_123-xyz', '/index.html'])('serves the app shell at %s with the public origin filled in', async (p) => {
    const res = await request(app).get(p);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain(`content="${PUBLIC_ORIGIN}/og-image.png"`);
    expect(res.text).not.toContain(ORIGIN_PLACEHOLDER);
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('serves real files, with long caching for hashed assets', async () => {
    const robots = await request(app).get('/robots.txt');
    expect(robots.status).toBe(200);
    expect(robots.text).toContain('Disallow: /api/');
    const asset = await request(app).get('/assets/index-abc123.js');
    expect(asset.headers['cache-control']).toContain('immutable');
  });

  it.each(['/favicon.ico', '/sitemap.xml', '/.well-known/security.txt', '/assets/old-chunk.js'])('answers a missing file %s with a real 404, not the app (S4-4, S4-13)', async (p) => {
    const res = await request(app).get(p);
    expect(res.status).toBe(404);
    expect(res.text).not.toContain('<div id="root">');
  });

  it('forbids framing in both headers', async () => {
    const res = await request(app).get('/');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
  });
});

describe('public server facts and error reports', () => {
  it('health reports which database holds the accounts', async () => {
    const res = await request(app).get('/api/health');
    expect(res.body).toMatchObject({ ok: true, database: 'embedded' }); // tests run without DATABASE_URL
    expect(res.body.proxy).toEqual({ trust: 'none', hops: 1, resolvesVisitor: false });
    expect(JSON.stringify(res.body)).not.toMatch(/\d+\.\d+\.\d+\.\d+|::1/); // never any addresses
  });

  it('reports whether reset emails can be delivered', async () => {
    const res = await request(app).get('/api/meta');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ emailDelivery: true }); // not production: the console transport is the intended channel
  });

  it('accepts browser error reports and rejects malformed ones', async () => {
    const send = (body: object) => request(app).post('/api/client-errors').set('X-Requested-With', 'synerpulse').send(body);
    expect((await send({ kind: 'error', message: 'TypeError: x is undefined', stack: 'at f (a.js:1:1)', path: '/ledger' })).status).toBe(204);
    expect((await send({ kind: 'nope', message: 'x', path: '/' })).status).toBe(400);
    expect((await send({ kind: 'error', message: 'x'.repeat(501), path: '/' })).status).toBe(400);
    // Still behind the CSRF guard like every other POST.
    expect((await request(app).post('/api/client-errors').send({ kind: 'error', message: 'x', path: '/' })).status).toBe(403);
  });
});

describe('production email facts', () => {
  it('says email cannot be delivered when production runs the console transport', async () => {
    const prod = loadConfig({ NODE_ENV: 'production', APP_ORIGIN: PUBLIC_ORIGIN, EMAIL_TRANSPORT: 'console' } as NodeJS.ProcessEnv);
    setDeps({ db: database.db, config: prod, email: createMemoryEmail(), storage: createMemoryStorage() });
    const prodApp = createApp();
    expect((await request(prodApp).get('/api/meta')).body).toEqual({ emailDelivery: false });
  });
});
