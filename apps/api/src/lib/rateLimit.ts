import type { Request, RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { isDemoEmail } from '@synerpulse/shared';
import { deps } from './deps';

interface LimiterOptions {
  /** Add the target email to the key (credential endpoints). */
  keyByEmail?: boolean;
  /** Count only failed requests (status >= 400), so people who sign in successfully are never limited. */
  failedOnly?: boolean;
  /** Extra per-request exemption, on top of the global on/off switch. */
  exempt?: (req: Request) => boolean;
}

/**
 * Limiters are created once at module load (express-rate-limit requires this) and consult the
 * runtime configuration on every request via `skip`, so tests can disable them.
 *
 * They key on `req.ip`, which is only the visitor's address when `TRUST_PROXY` matches the proxies
 * in front of the app (see lib/proxy.ts and live-audit finding S4-7).
 */
function limiter(windowMs: number, limit: number, message: string, opts: LimiterOptions = {}): RequestHandler {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipSuccessfulRequests: opts.failedOnly ?? false,
    skip: (r) => !deps().config.rateLimitEnabled || (opts.exempt?.(r) ?? false),
    // Key on IP, plus the target email for credential endpoints, so one attacker cannot lock
    // out every user and one account cannot be brute-forced from many requests.
    keyGenerator: (r) => {
      const ip = r.ip ?? 'unknown';
      const email = opts.keyByEmail && typeof r.body?.email === 'string' ? r.body.email.toLowerCase().slice(0, 254) : '';
      return `${ip}|${email}`;
    },
    validate: { keyGeneratorIpFallback: false },
    handler: (_r, response) => {
      response.status(429).json({ error: { code: 'rate_limited', message } });
    },
  });
}

/**
 * Sign-in: only failed attempts count. The public demo account is exempt: its password is
 * published on the sign-in page, so brute-force protection means nothing for it, and many visitors
 * sharing one network (a classroom, a conference) must all be able to open the demo.
 * The global API limit still applies to it.
 */
export const loginLimiter = limiter(15 * 60_000, 10, 'Too many sign-in attempts. Please wait 15 minutes and try again.', {
  keyByEmail: true,
  failedOnly: true,
  exempt: (r) => deps().config.demoMode && typeof r.body?.email === 'string' && isDemoEmail(r.body.email.trim()),
});
export const registerLimiter = limiter(60 * 60_000, 10, 'Too many accounts created from this network. Try again later.');
export const passwordResetLimiter = limiter(60 * 60_000, 5, 'Too many reset requests. Please try again later.', { keyByEmail: true });
export const apiLimiter = limiter(60_000, 300, 'You are making requests too quickly. Please slow down.');
export const uploadLimiter = limiter(60 * 60_000, 60, 'Upload limit reached. Please try again later.');
export const clientErrorLimiter = limiter(60_000, 20, 'Too many error reports.');
