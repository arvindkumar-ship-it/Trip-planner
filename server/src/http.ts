import type { IncomingMessage, ServerResponse } from 'node:http';
import { config } from './config';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Machine-readable reason the web app can act on (e.g. 'upgrade_required'). */
    readonly code?: string,
  ) {
    super(message);
  }
}

const MAX_BODY_BYTES = 256 * 1024;

export async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'Request body is too large.');
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

export function parseJsonBody(raw: Buffer): unknown {
  try {
    return JSON.parse(raw.toString('utf8') || 'null');
  } catch {
    throw new HttpError(400, 'Request body is not valid JSON.');
  }
}

/** Kept for the engine endpoints written before the SaaS layer. */
export async function readJson(request: IncomingMessage): Promise<unknown> {
  return parseJsonBody(await readBody(request));
}

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self)',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

/**
 * The page CSP: own scripts plus Razorpay Checkout, nothing inline. The map (MapLibre) runs its
 * tile workers from blob: URLs and loads tiles, glyphs and terrain from OpenFreeMap and Mapterhorn;
 * place photos come from Wikimedia Commons; type from Google Fonts.
 */
const MAP_HOSTS = 'https://tiles.openfreemap.org https://tiles.mapterhorn.com https://s3.amazonaws.com';
export const PAGE_CSP = [
  "default-src 'self'",
  "script-src 'self' https://checkout.razorpay.com",
  "worker-src 'self' blob:",
  "child-src blob:",
  "frame-src https://api.razorpay.com https://checkout.razorpay.com",
  `connect-src 'self' https://lumberjack.razorpay.com ${MAP_HOSTS}`,
  `img-src 'self' data: blob: https://upload.wikimedia.org https://commons.wikimedia.org ${MAP_HOSTS}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

export function securityHeaders(): Record<string, string> {
  return config.production ? { ...SECURITY_HEADERS, 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : SECURITY_HEADERS;
}

export function sendJson(response: ServerResponse, status: number, body: unknown, headers: Record<string, string | string[]> = {}): void {
  const payload = JSON.stringify(body ?? null);
  response.writeHead(status, {
    ...securityHeaders(),
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    ...headers,
  });
  response.end(payload);
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      // A malformed cookie is ignored rather than failing the request.
    }
  }
  return cookies;
}

export function serializeCookie(name: string, value: string, maxAgeSeconds: number): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAgeSeconds}`];
  if (config.production) parts.push('Secure');
  return parts.join('; ');
}

export function clientIp(request: IncomingMessage): string {
  if (config.trustProxy) {
    const forwarded = request.headers['x-forwarded-for'];
    const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
    if (first) return first;
  }
  return request.socket.remoteAddress ?? 'unknown';
}
