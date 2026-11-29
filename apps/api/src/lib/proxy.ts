import net from 'node:net';

/**
 * Which proxies in front of the app may set the client IP (`X-Forwarded-For`).
 *
 * Express trusts exactly the hops this returns `true` for, walking from the socket peer (hop 0)
 * towards the client, and takes the first untrusted address as `req.ip`. Rate limits key on
 * `req.ip`, so trusting too few hops makes every visitor share the proxy's address, and trusting
 * too many lets a client forge its IP.
 *
 * - `false`: no proxy (direct connections).
 * - a number N: trust exactly N hops (`true` in the environment means 1).
 * - `'cloudflare'`: trust 1 hop (the platform's load balancer) plus any further hop whose address
 *   is a published Cloudflare edge range. Render routes public traffic Cloudflare → Render load
 *   balancer → app, so a fixed hop count of 1 yields a Cloudflare edge IP, not the visitor
 *   (live-audit finding S4-7). Forged `X-Forwarded-For` entries sit to the left of the real
 *   client address, which is not a Cloudflare address, so they are never reached.
 */
export type TrustProxySetting = false | number | 'cloudflare';

/** Cloudflare's published edge ranges (https://www.cloudflare.com/ips/, fetched 2026-11-28). */
export const CLOUDFLARE_RANGES = {
  ipv4: [
    '173.245.48.0/20',
    '103.21.244.0/22',
    '103.22.200.0/22',
    '103.31.4.0/22',
    '141.101.64.0/18',
    '108.162.192.0/18',
    '190.93.240.0/20',
    '188.114.96.0/20',
    '197.234.240.0/22',
    '198.41.128.0/17',
    '162.158.0.0/15',
    '104.16.0.0/13',
    '104.24.0.0/14',
    '172.64.0.0/13',
    '131.0.72.0/22',
  ],
  ipv6: ['2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32'],
};

const cloudflare = new net.BlockList();
for (const range of CLOUDFLARE_RANGES.ipv4) {
  const [ip, bits] = range.split('/');
  cloudflare.addSubnet(ip!, Number(bits), 'ipv4');
}
for (const range of CLOUDFLARE_RANGES.ipv6) {
  const [ip, bits] = range.split('/');
  cloudflare.addSubnet(ip!, Number(bits), 'ipv6');
}

export function isCloudflareAddress(addr: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(addr);
  const ip = mapped ? mapped[1]! : addr;
  const family = net.isIP(ip);
  if (!family) return false;
  return cloudflare.check(ip, family === 4 ? 'ipv4' : 'ipv6');
}

/** Parses `TRUST_PROXY`: true/1 → 1 hop, false/0 → none, an integer → that many hops, or "cloudflare". */
export function parseTrustProxy(raw: string | undefined): TrustProxySetting {
  if (raw === undefined || raw === '') return false;
  const v = raw.trim().toLowerCase();
  if (v === 'cloudflare') return 'cloudflare';
  if (v === 'true') return 1;
  if (v === 'false') return false;
  if (/^\d+$/.test(v)) {
    const n = Number(v);
    if (n > 10) throw new Error('TRUST_PROXY hop count must be at most 10');
    return n === 0 ? false : n;
  }
  throw new Error('TRUST_PROXY must be true, false, a hop count, or "cloudflare"');
}

/** The value to hand to `app.set('trust proxy', …)`. */
export function expressTrustProxy(setting: TrustProxySetting): false | number | ((addr: string, hop: number) => boolean) {
  if (setting !== 'cloudflare') return setting;
  return (addr, hop) => hop === 0 || isCloudflareAddress(addr);
}
