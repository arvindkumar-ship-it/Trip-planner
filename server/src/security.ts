import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError } from './http';

const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, keylen: number, options: { N: number; r: number; p: number; maxmem: number }) => Promise<Buffer>;

/**
 * Passwords: scrypt (memory-hard, built into Node), parameters stored with the
 * hash so they can be raised later without breaking old accounts.
 */
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: 64 * 1024 * 1024 });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64url'), hash.toString('base64url')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64url');
  const actual = await scrypt(password, Buffer.from(salt, 'base64url'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: 64 * 1024 * 1024,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Verifying against a fixed hash keeps "unknown email" as slow as "wrong password". */
let dummyHash: Promise<string> | null = null;
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= hashPassword('raahgir-timing-equaliser');
  await verifyPassword(password, await dummyHash);
}

export function checkPasswordStrength(password: string, email: string): void {
  if (password.length < 10) throw new HttpError(400, 'Use at least 10 characters for your password.');
  if (password.length > 200) throw new HttpError(400, 'Password is too long.');
  const lower = password.toLowerCase();
  const local = (email.split('@')[0] ?? '').toLowerCase();
  if (lower === email.toLowerCase() || (local.length >= 4 && lower.includes(local))) {
    throw new HttpError(400, 'Your password should not contain your email address.');
  }
  if (new Set(password).size < 5) throw new HttpError(400, 'That password is too easy to guess. Mix in more different characters.');
}

/**
 * Fixed-window limiter kept in memory. Enough for one process; with several
 * instances behind a load balancer it becomes per-instance, which is stated
 * in the README.
 */
export class RateLimiter {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  hit(key: string, message = 'Too many attempts. Please wait a few minutes and try again.'): void {
    if (process.env.RAAHGIR_RATE_LIMIT === 'off') return;
    const now = Date.now();
    if (this.windows.size > 50_000) this.sweep(now);
    const window = this.windows.get(key);
    if (!window || window.resetAt <= now) {
      this.windows.set(key, { count: 1, resetAt: now + this.windowMs });
      return;
    }
    window.count++;
    if (window.count > this.limit) throw new HttpError(429, message, 'rate_limited');
  }

  reset(key: string) {
    this.windows.delete(key);
  }

  private sweep(now: number) {
    for (const [key, window] of this.windows) if (window.resetAt <= now) this.windows.delete(key);
  }
}

export const limits = {
  login: new RateLimiter(8, 15 * 60_000),
  signup: new RateLimiter(6, 60 * 60_000),
  recovery: new RateLimiter(5, 60 * 60_000),
  oauth: new RateLimiter(30, 15 * 60_000),
  anonymousPlan: new RateLimiter(5, 60 * 60_000),
  apiKey: new RateLimiter(60, 60_000),
  sharedView: new RateLimiter(120, 60_000),
  track: new RateLimiter(240, 60_000),
  /** Maps, weather, photos and hotels: generous for one family, a wall for a scraper. */
  geo: new RateLimiter(300, 10 * 60_000),
  /** A phone reports its position every few seconds at most. */
  live: new RateLimiter(60, 60_000),
  previewOptions: new RateLimiter(8, 60 * 60_000),
};
