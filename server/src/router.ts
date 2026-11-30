import type { IncomingMessage, ServerResponse } from 'node:http';
import { config } from './config';
import type { Database } from './db';
import { HttpError, clientIp, parseCookies, parseJsonBody, readBody, sendJson, serializeCookie, securityHeaders } from './http';
import type { PlanPool } from './planPool';
import { resolveSession, type Principal } from './services/accounts';
import { resolveApiKey } from './services/platform';
import { limits } from './security';
import { tag, visitorOf, type Telemetry } from './telemetry';

/**
 * A deliberately small router. Each route declares how it is authenticated:
 *   public   – anyone
 *   optional – a session if there is one
 *   user     – a browser session (cookie), with CSRF protection on writes
 *   apiKey   – an agency API key (Authorization: Bearer rgk_...)
 *   webhook  – public, signed by the sender instead (no CSRF header)
 */

export type AuthMode = 'public' | 'optional' | 'user' | 'apiKey' | 'webhook';

export const SESSION_COOKIE = 'rg_session';

export interface App {
  db: Database;
  pool: PlanPool;
  telemetry: Telemetry;
}

export class Ctx {
  params: Record<string, string> = {};
  principal: Principal | null = null;
  private rawBody: Buffer | null = null;
  private readonly outgoingCookies: string[] = [];
  readonly url: URL;
  readonly ip: string;
  readonly cookies: Record<string, string>;

  constructor(
    readonly app: App,
    readonly req: IncomingMessage,
    readonly res: ServerResponse,
  ) {
    this.url = new URL(req.url ?? '/', 'http://localhost');
    this.ip = clientIp(req);
    this.cookies = parseCookies(req.headers.cookie);
  }

  get db() {
    return this.app.db;
  }

  /** The authenticated principal; routes marked 'user' or 'apiKey' always have one. */
  get who(): Principal {
    if (!this.principal) throw new HttpError(401, 'Please sign in.', 'unauthenticated');
    return this.principal;
  }

  async raw(): Promise<Buffer> {
    this.rawBody ??= await readBody(this.req);
    return this.rawBody;
  }

  async body(): Promise<unknown> {
    return parseJsonBody(await this.raw());
  }

  setCookie(name: string, value: string, maxAgeSeconds: number) {
    this.outgoingCookies.push(serializeCookie(name, value, maxAgeSeconds));
  }

  get cookieHeader(): Record<string, string[]> {
    return this.outgoingCookies.length ? { 'Set-Cookie': this.outgoingCookies } : {};
  }

  get userAgent() {
    return String(this.req.headers['user-agent'] ?? '');
  }
}

/** Return this from a handler to send something other than 200 JSON. */
export class Reply {
  constructor(
    readonly status: number,
    readonly body: unknown,
    readonly contentType = 'application/json; charset=utf-8',
    readonly headers: Record<string, string> = {},
  ) {}
}

/** Return this from a handler that wrote its own response (a live event stream). */
export const STREAMED = Symbol('streamed');

type Handler = (ctx: Ctx) => unknown | Promise<unknown>;

interface Route {
  method: string;
  segments: string[];
  auth: AuthMode;
  handler: Handler;
}

export class Router {
  private readonly routes: Route[] = [];
  static pattern(route: Route) {
    return '/' + route.segments.join('/');
  }

  add(method: string, path: string, auth: AuthMode, handler: Handler) {
    this.routes.push({ method, segments: path.split('/').filter(Boolean), auth, handler });
    return this;
  }

  private match(method: string, path: string): { route: Route; params: Record<string, string> } | { methodMismatch: true } | null {
    const parts = path.split('/').filter(Boolean);
    let methodMismatch = false;
    for (const route of this.routes) {
      if (route.segments.length !== parts.length) continue;
      const params: Record<string, string> = {};
      const fits = route.segments.every((segment, index) => {
        const part = parts[index]!;
        if (segment.startsWith(':')) {
          try {
            params[segment.slice(1)] = decodeURIComponent(part);
          } catch {
            return false;
          }
          return true;
        }
        return segment === part;
      });
      if (!fits) continue;
      if (route.method !== method) {
        methodMismatch = true;
        continue;
      }
      return { route, params };
    }
    return methodMismatch ? { methodMismatch: true } : null;
  }

  /** Handles the request if a route matches; returns false so the caller can serve static files. */
  async handle(app: App, req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const ctx = new Ctx(app, req, res);
    const found = this.match(req.method ?? 'GET', ctx.url.pathname);
    if (!found) return false;

    try {
      if ('methodMismatch' in found) throw new HttpError(405, 'Method not allowed.');
      ctx.params = found.params;
      tag(res, { route: `${found.route.method} ${Router.pattern(found.route)}`, visitorId: visitorOf(ctx.cookies).id });
      authenticate(ctx, found.route.auth);
      tag(res, { userId: ctx.principal?.user.id ?? null, workspaceId: ctx.principal?.workspace.id ?? null, apiKeyId: ctx.principal?.apiKeyId ?? null });
      const result = await found.route.handler(ctx);
      if (result === STREAMED) return true;
      if (result instanceof Reply) {
        if (result.contentType.startsWith('application/json')) sendJson(res, result.status, result.body, { ...ctx.cookieHeader, ...result.headers });
        else {
          const payload = Buffer.from(String(result.body));
          res.writeHead(result.status, { ...securityHeaders(), 'Content-Type': result.contentType, 'Content-Length': payload.length, 'Cache-Control': 'no-store', ...ctx.cookieHeader, ...result.headers });
          res.end(payload);
        }
      } else {
        sendJson(res, 200, result ?? { ok: true }, ctx.cookieHeader);
      }
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 500) console.error(error);
      const message = status === 500 ? 'Something went wrong on our side. Please try again.' : (error as Error).message;
      if (res.headersSent) {
        res.end();
        return true;
      }
      sendJson(res, status, { error: message, code: error instanceof HttpError ? error.code : undefined }, ctx.cookieHeader);
    }
    return true;
  }
}

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/** Host of the configured public URL, e.g. localhost:5173 in development. */
const PUBLIC_HOST = new URL(config.publicUrl).host;

function authenticate(ctx: Ctx, mode: AuthMode) {
  if (mode === 'webhook') return;
  if (mode === 'public') {
    requireCsrf(ctx);
    return;
  }

  if (mode === 'apiKey') {
    const header = String(ctx.req.headers.authorization ?? '');
    const secret = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const principal = secret ? resolveApiKey(ctx.db, secret) : null;
    if (!principal) throw new HttpError(401, 'Missing or invalid API key. Send Authorization: Bearer rgk_...', 'unauthenticated');
    limits.apiKey.hit(principal.apiKeyId!, 'Rate limit: 60 requests a minute per key.');
    ctx.principal = principal;
    return;
  }

  const token = ctx.cookies[SESSION_COOKIE];
  const principal = token ? resolveSession(ctx.db, token) : null;
  if (token && !principal) ctx.setCookie(SESSION_COOKIE, '', 0);
  if (mode === 'user' && !principal) throw new HttpError(401, 'Please sign in.', 'unauthenticated');
  ctx.principal = principal;

  requireCsrf(ctx);
}

/**
 * CSRF: the session cookie is SameSite=Lax, and every browser write must also
 * carry a custom header, which a cross-site form or image cannot add without
 * CORS (this API sends no CORS headers). Applied to public writes too, so
 * nobody can sign a visitor into an attacker's account. A foreign Origin is
 * refused outright. Our own origin is the Host the request arrived on, or the
 * configured public URL (a dev proxy or a hosting front end may rewrite Host).
 */
function requireCsrf(ctx: Ctx) {
  if (!UNSAFE.has(ctx.req.method ?? 'GET')) return;
  const origin = ctx.req.headers.origin;
  const host = ctx.req.headers.host;
  if (origin && host) {
    let originHost = '';
    try {
      originHost = new URL(origin).host;
    } catch {
      // "null" or malformed: treated as foreign.
    }
    if (originHost !== host && originHost !== PUBLIC_HOST) throw new HttpError(403, 'Cross-site request refused.');
  }
  if (ctx.req.headers['x-raahgir-csrf'] !== '1') throw new HttpError(403, 'Missing CSRF header.');
}
