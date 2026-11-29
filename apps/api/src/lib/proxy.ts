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
 * - a number N: trust exactly N hops (`true` in the environment means 1, except on Render).
 * - `'cloudflare'`: trust the socket peer (the platform's load balancer), plus any further hop
 *   whose address is a published Cloudflare edge range or a private/internal address. Render
 *   routes public traffic Cloudflare → Render's proxies → app, so a fixed hop count of 1 yields a
 *   proxy address, not the visitor (live-audit finding S4-7). Forged `X-Forwarded-For` entries
 *   sit to the left of the real client address, which is neither Cloudflare nor private (a
 *   visitor arriving over the internet has a public address), so they are never reached.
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

/** Addresses that only exist inside a provider's network: loopback, RFC 1918, carrier-grade NAT, link-local, IPv6 ULA. */
export const INTERNAL_RANGES = {
  ipv4: ['127.0.0.0/8', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10', '169.254.0.0/16'],
  ipv6: ['::1/128', 'fc00::/7', 'fe80::/10'],
};

function blockList(ranges: { ipv4: string[]; ipv6: string[] }): net.BlockList {
  const list = new net.BlockList();
  for (const [family, entries] of [['ipv4', ranges.ipv4], ['ipv6', ranges.ipv6]] as const) {
    for (const range of entries) {
      const [ip, bits] = range.split('/');
      list.addSubnet(ip!, Number(bits), family);
    }
  }
  return list;
}
const cloudflare = blockList(CLOUDFLARE_RANGES);
const internal = blockList(INTERNAL_RANGES);

function normalise(addr: string): { ip: string; family: 'ipv4' | 'ipv6' } | null {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(addr);
  const ip = mapped ? mapped[1]! : addr;
  const family = net.isIP(ip);
  return family ? { ip, family: family === 4 ? 'ipv4' : 'ipv6' } : null;
}

export function isCloudflareAddress(addr: string): boolean {
  const n = normalise(addr);
  return n ? cloudflare.check(n.ip, n.family) : false;
}

export function isInternalAddress(addr: string): boolean {
  const n = normalise(addr);
  return n ? internal.check(n.ip, n.family) : false;
}

/**
 * Parses `TRUST_PROXY`: true/1 → 1 hop, false/0 → none, an integer → that many hops, or "cloudflare".
 * On Render (`RENDER=true` is set by the platform) traffic always arrives through Cloudflare and
 * Render's own proxies, so an unset or `true` value means "cloudflare" there. A Blueprint change to
 * `TRUST_PROXY` doesn't reach an existing service until it is synced, and this keeps such a service correct.
 */
export function parseTrustProxy(raw: string | undefined, onRender = false): TrustProxySetting {
  const v = (raw ?? '').trim().toLowerCase();
  if (onRender && (v === '' || v === 'true' || v === '1')) return 'cloudflare';
  if (v === '') return false;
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
  return (addr, hop) => hop === 0 || isCloudflareAddress(addr) || isInternalAddress(addr);
}

/**
 * Address-free summary for `/api/health`, so the live set-up can be checked from outside: the
 * trust mode, how many hops the request passed through, and whether the resolved client IP is a
 * real visitor (not a Cloudflare or internal proxy address). No IP addresses are included.
 */
export function proxySummary(setting: TrustProxySetting, req: { ip?: string; socket: { remoteAddress?: string }; headers: Record<string, string | string[] | undefined> }) {
  const xff = req.headers['x-forwarded-for'];
  const forwarded = (Array.isArray(xff) ? xff.join(',') : (xff ?? '')).split(',').filter((s) => s.trim()).length;
  const ip = req.ip ?? req.socket.remoteAddress ?? '';
  return {
    trust: setting === false ? 'none' : String(setting),
    hops: forwarded + 1,
    resolvesVisitor: setting !== false && !isCloudflareAddress(ip) && !isInternalAddress(ip),
  };
}
