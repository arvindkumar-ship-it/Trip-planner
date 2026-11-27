import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** Small shared helpers: ids, tokens, hashing, time. */

export const newId = (prefix: string) => `${prefix}_${randomBytes(12).toString('base64url')}`;

/** A bearer secret: 32 random bytes. Only its SHA-256 is ever stored. */
export const newToken = () => randomBytes(32).toString('base64url');

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export const hmacSha256Hex = (secret: string, value: string | Buffer) => createHmac('sha256', secret).update(value).digest('hex');

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Overridable clock, so tests can move time (subscription expiry, token expiry). */
export const clock = { now: () => new Date() };

export const nowIso = () => clock.now().toISOString();

export const addDaysIso = (days: number, from = clock.now()) => new Date(from.getTime() + days * 86_400_000).toISOString();

export const addMinutesIso = (minutes: number, from = clock.now()) => new Date(from.getTime() + minutes * 60_000).toISOString();

/** Billing months follow India Standard Time, so a plan bought on 1 March at 01:00 IST counts in March. */
export function istPeriod(date = clock.now()): string {
  const ist = new Date(date.getTime() + 330 * 60_000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}`;
}

export const parseJson = <T>(text: string | null | undefined, fallback: T): T => {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
};

export const normalizeEmail = (email: string) => email.trim().toLowerCase();
