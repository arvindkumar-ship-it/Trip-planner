import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Database } from './db';
import { clientIp, serializeCookie } from './http';
import { newId, nowIso } from './util';

/**
 * Request telemetry for the operator's console: every API call and every page
 * view the web app reports, with who, from where (IP + CDN geo headers), on
 * what device and how long it took. Writes are batched (one transaction per
 * second) so logging never slows a request down.
 */

export const VISITOR_COOKIE = 'rg_vid';
const VISITOR_SECONDS = 365 * 86_400;

export interface LogEntry {
  at: string;
  kind: 'api' | 'page';
  userId: string | null;
  workspaceId: string | null;
  apiKeyId: string | null;
  visitorId: string | null;
  method: string;
  route: string;
  path: string;
  status: number;
  ms: number;
  bytes: number;
  ip: string | null;
  ua: string | null;
  referrer: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  internal: boolean;
}

/** What the router learned about a request, read back when the response finishes. */
export interface RequestMeta {
  route?: string;
  userId?: string | null;
  workspaceId?: string | null;
  apiKeyId?: string | null;
  visitorId?: string | null;
  setVisitor?: string;
}

const metaOf = new WeakMap<ServerResponse, RequestMeta>();
export const tag = (res: ServerResponse, patch: RequestMeta) => metaOf.set(res, { ...metaOf.get(res), ...patch });

const header = (req: IncomingMessage, name: string): string | null => {
  const value = req.headers[name];
  const text = Array.isArray(value) ? value[0] : value;
  return text ? String(text) : null;
};

const decode = (value: string | null) => {
  if (!value) return null;
  try {
    return decodeURIComponent(value).slice(0, 80);
  } catch {
    return value.slice(0, 80);
  }
};

/** Country, region and city from the CDN in front of us (Vercel or Cloudflare); null when running without one. */
export function geoOf(req: IncomingMessage) {
  return {
    country: (header(req, 'x-vercel-ip-country') ?? header(req, 'cf-ipcountry') ?? null)?.slice(0, 2).toUpperCase() ?? null,
    region: decode(header(req, 'x-vercel-ip-country-region')),
    city: decode(header(req, 'x-vercel-ip-city')),
  };
}

const INTERNAL = /^\/api\/(admin|health|track|config)(\/|$)/;
/** Requests the app repeats while it waits: a background plan's status, live positions. */
const STATUS_POLL = /^\/api\/(try\/options\/[^/]+|trips\/[^/]+\/itinerary\/options\/[^/]+|trips\/[^/]+\/live(\/stream)?|share\/[^/]+\/live(\/stream)?)$/;

export class Telemetry {
  private buffer: LogEntry[] = [];
  private readonly timer: NodeJS.Timeout;

  constructor(private readonly db: Database) {
    // Every write to the database is also a change Litestream copies to Backblaze, and B2 bills the
    // listing that follows. Writing the traffic log in batches every 15 seconds, rather than every
    // second, cuts those changes more than tenfold; the admin console reads it a few seconds later.
    this.timer = setInterval(() => this.flush(), 15_000);
    this.timer.unref();
  }

  record(entry: LogEntry) {
    this.buffer.push(entry);
    if (this.buffer.length >= 200) this.flush();
  }

  /** Called by the HTTP server when a response has been sent. */
  recordResponse(req: IncomingMessage, res: ServerResponse, startedAt: number) {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (!path.startsWith('/api/')) return;
    // The app asks these every few seconds while it waits (a plan being made, live positions):
    // logging each one would fill the table and keep the database, and its backup, busy for nothing.
    if (req.method === 'GET' && STATUS_POLL.test(path)) return;
    const meta = metaOf.get(res) ?? {};
    const geo = geoOf(req);
    this.record({
      at: nowIso(),
      kind: 'api',
      userId: meta.userId ?? null,
      workspaceId: meta.workspaceId ?? null,
      apiKeyId: meta.apiKeyId ?? null,
      visitorId: meta.visitorId ?? null,
      method: req.method ?? 'GET',
      route: meta.route ?? '(no route)',
      path: path.slice(0, 200),
      status: res.statusCode,
      ms: Math.round((performance.now() - startedAt) * 10) / 10,
      bytes: Number(res.getHeader('content-length') ?? 0) || 0,
      ip: clientIp(req),
      ua: header(req, 'user-agent')?.slice(0, 300) ?? null,
      referrer: null,
      ...geo,
      internal: INTERNAL.test(path),
    });
  }

  /** Writes buffered rows in one transaction and refreshes each user's last-seen details. */
  flush() {
    if (this.buffer.length === 0) return;
    const batch = this.buffer.splice(0);
    try {
      this.db.tx(() => {
        const latest = new Map<string, LogEntry>();
        for (const e of batch) {
          this.db.run(
            `INSERT INTO request_log (at, kind, user_id, workspace_id, api_key_id, visitor_id, method, route, path, status, ms, bytes, ip, ua, referrer, country, region, city, internal)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [e.at, e.kind, e.userId, e.workspaceId, e.apiKeyId, e.visitorId, e.method, e.route, e.path, e.status, e.ms, e.bytes, e.ip, e.ua, e.referrer, e.country, e.region, e.city, e.internal ? 1 : 0],
          );
          if (e.userId && !e.internal) latest.set(e.userId, e);
        }
        for (const [userId, e] of latest) {
          this.db.run('UPDATE users SET last_seen_at = ?, last_ip = ?, last_country = COALESCE(?, last_country), last_city = COALESCE(?, last_city) WHERE id = ?', [e.at, e.ip, e.country, e.city, userId]);
        }
      });
    } catch (error) {
      console.error('Could not write request log', error);
    }
  }

  close() {
    clearInterval(this.timer);
    this.flush();
  }
}

/** Reads the visitor cookie, or mints one and tells the caller which Set-Cookie to send. */
export function visitorOf(cookies: Record<string, string>): { id: string; cookie: string | null } {
  const existing = cookies[VISITOR_COOKIE];
  if (existing && /^vis_[A-Za-z0-9_-]{10,40}$/.test(existing)) return { id: existing, cookie: null };
  const id = newId('vis');
  return { id, cookie: serializeCookie(VISITOR_COOKIE, id, VISITOR_SECONDS) };
}

/** First referrer host and first page of a visitor: where they came from. */
export function referrerHost(referrer: string | null | undefined, ownHost: string): string | null {
  if (!referrer) return null;
  try {
    const host = new URL(referrer).host.replace(/^www\./, '');
    return host && host !== ownHost ? host.slice(0, 80) : null;
  } catch {
    return null;
  }
}

export function describeDevice(ua: string | null | undefined) {
  const text = ua ?? '';
  const browser = /Edg\//.test(text) ? 'Edge' : /OPR\//.test(text) ? 'Opera' : /Chrome\//.test(text) ? 'Chrome' : /Firefox\//.test(text) ? 'Firefox' : /Safari\//.test(text) ? 'Safari' : /curl|python|node|axios|go-http/i.test(text) ? 'Script / API' : 'Other';
  const os = /Android/.test(text) ? 'Android' : /iPhone|iPad/.test(text) ? 'iOS' : /Windows/.test(text) ? 'Windows' : /Mac OS/.test(text) ? 'macOS' : /Linux/.test(text) ? 'Linux' : 'Other';
  const kind = /Mobile|Android|iPhone/.test(text) ? 'Mobile' : /iPad|Tablet/.test(text) ? 'Tablet' : 'Desktop';
  return { browser, os, kind, label: `${browser} on ${os}` };
}
