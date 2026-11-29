import { describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import { expressTrustProxy, isCloudflareAddress, isInternalAddress, parseTrustProxy, proxySummary, type TrustProxySetting } from '../src/lib/proxy';

/** A bare app that reports the client IP Express resolved (supertest connects from 127.0.0.1 = hop 0). */
function ipApp(setting: TrustProxySetting) {
  const app = express();
  if (setting !== false) app.set('trust proxy', expressTrustProxy(setting));
  app.get('/ip', (req, res) => res.send(req.ip));
  return app;
}
const ipFor = async (setting: TrustProxySetting, xff?: string) => {
  const r = request(ipApp(setting)).get('/ip');
  return (await (xff ? r.set('X-Forwarded-For', xff) : r)).text;
};

describe('TRUST_PROXY parsing', () => {
  it('accepts booleans, hop counts and "cloudflare"', () => {
    expect(parseTrustProxy(undefined)).toBe(false);
    expect(parseTrustProxy('false')).toBe(false);
    expect(parseTrustProxy('0')).toBe(false);
    expect(parseTrustProxy('true')).toBe(1);
    expect(parseTrustProxy('1')).toBe(1);
    expect(parseTrustProxy('2')).toBe(2);
    expect(parseTrustProxy(' Cloudflare ')).toBe('cloudflare');
    expect(() => parseTrustProxy('yes')).toThrow();
    expect(() => parseTrustProxy('99')).toThrow();
  });

  it('on Render, an unset or "true" value means the Render + Cloudflare chain', () => {
    expect(parseTrustProxy(undefined, true)).toBe('cloudflare');
    expect(parseTrustProxy('true', true)).toBe('cloudflare');
    expect(parseTrustProxy('1', true)).toBe('cloudflare');
    expect(parseTrustProxy('2', true)).toBe(2); // an explicit hop count still wins
    expect(parseTrustProxy('false', true)).toBe(false);
  });

  it('recognises internal addresses', () => {
    for (const a of ['10.1.2.3', '172.20.0.5', '192.168.1.1', '100.64.3.4', '127.0.0.1', '::1', 'fd00::5', '::ffff:10.0.0.9']) expect(isInternalAddress(a), a).toBe(true);
    for (const a of ['203.0.113.9', '104.16.0.1', '8.8.8.8', '2001:db8::1']) expect(isInternalAddress(a), a).toBe(false);
  });

  it('recognises Cloudflare edge addresses, including IPv4-mapped IPv6', () => {
    expect(isCloudflareAddress('104.16.0.1')).toBe(true);
    expect(isCloudflareAddress('172.70.1.2')).toBe(true);
    expect(isCloudflareAddress('::ffff:162.158.1.1')).toBe(true);
    expect(isCloudflareAddress('2606:4700::1')).toBe(true);
    expect(isCloudflareAddress('203.0.113.9')).toBe(false);
    expect(isCloudflareAddress('10.0.0.1')).toBe(false);
    expect(isCloudflareAddress('not-an-ip')).toBe(false);
  });
});

describe('client IP resolution (S4-7)', () => {
  // Render's real chain: visitor → Cloudflare edge → Render load balancer → app. The load balancer
  // appends the edge's address to X-Forwarded-For, after the visitor's.
  const visitor = '203.0.113.9';
  const edge = '104.16.0.1';

  it('one trusted hop resolves to the Cloudflare edge, not the visitor (the live bug)', async () => {
    expect(await ipFor(1, `${visitor}, ${edge}`)).toBe(edge);
  });

  it('"cloudflare" resolves to the visitor', async () => {
    expect(await ipFor('cloudflare', `${visitor}, ${edge}`)).toBe(visitor);
  });

  it('"cloudflare" ignores addresses a client forges in X-Forwarded-For', async () => {
    expect(await ipFor('cloudflare', `1.2.3.4, ${visitor}, ${edge}`)).toBe(visitor);
    expect(await ipFor('cloudflare', `104.16.9.9, ${visitor}, ${edge}`)).toBe(visitor);
  });

  it('"cloudflare" still works when no Cloudflare hop is present', async () => {
    expect(await ipFor('cloudflare', visitor)).toBe(visitor);
    expect(await ipFor('cloudflare', `1.2.3.4, ${visitor}`)).toBe(visitor);
  });

  it('"cloudflare" also passes through internal proxy hops (Cloudflare → edge proxy → internal proxy → app)', async () => {
    expect(await ipFor('cloudflare', `${visitor}, ${edge}, 10.20.30.40`)).toBe(visitor);
    expect(await ipFor('cloudflare', `9.9.9.9, ${visitor}, ${edge}, 10.20.30.40`)).toBe(visitor);
    // A client cannot use a private address to hide: its real public address is reached first.
    expect(await ipFor('cloudflare', `10.0.0.1, ${visitor}, ${edge}`)).toBe(visitor);
  });

  it('summarises the proxy set-up without revealing addresses', () => {
    const req = (ip: string, xff?: string) => ({ ip, socket: { remoteAddress: '10.0.0.2' }, headers: xff ? { 'x-forwarded-for': xff } : {} });
    expect(proxySummary('cloudflare', req(visitor, `${visitor}, ${edge}`))).toEqual({ trust: 'cloudflare', hops: 3, resolvesVisitor: true });
    expect(proxySummary(1, req(edge, `${visitor}, ${edge}`))).toEqual({ trust: '1', hops: 3, resolvesVisitor: false });
    expect(proxySummary(false, req('10.0.0.2'))).toEqual({ trust: 'none', hops: 1, resolvesVisitor: false });
  });

  it('without trust, the socket address is used and X-Forwarded-For is ignored', async () => {
    expect(await ipFor(false, visitor)).toMatch(/127\.0\.0\.1|::1/);
  });
});
