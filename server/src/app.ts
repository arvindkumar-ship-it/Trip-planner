import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { config } from './config';
import { Database } from './db';
import { HttpError, PAGE_CSP, securityHeaders, sendJson } from './http';
import { PlanPool } from './planPool';
import { buildRouter } from './routes';
import type { App } from './router';
import { recoverInterruptedRuns } from './services/billing';
import { Telemetry } from './telemetry';

/** Where the health check answers: under /api (through the web app's proxy) and at the root (for pingers). */
const HEALTH_PATHS = new Set(['/api/health', '/health', '/healthz']);

const WEB_ROOT = fileURLToPath(new URL('../../web/dist/', import.meta.url));

export function createApp(dbPath = config.dbPath, workers = Math.max(1, Math.min(4, availableParallelism() - 1))) {
  const db = new Database(dbPath);
  const recovered = recoverInterruptedRuns(db);
  if (recovered > 0) console.log(`Refunded ${recovered} plan run(s) interrupted by the last shutdown.`);
  const app: App = { db, pool: new PlanPool(workers, 20), telemetry: new Telemetry(db) };
  const router = buildRouter();

  const server = createServer(async (request, response) => {
    // The health check answers first and alone: no database, no logging, no routing. Uptime pingers
    // hit it every few minutes to keep a free Render instance awake, and the web app asks it to know
    // when a sleeping server has woken. HEAD is answered too, as many monitors send HEAD.
    if ((request.method === 'GET' || request.method === 'HEAD') && HEALTH_PATHS.has((request.url ?? '').split('?')[0]!)) {
      const body = JSON.stringify({ status: 'ok', ok: true });
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) });
      response.end(request.method === 'HEAD' ? undefined : body);
      return;
    }
    const startedAt = performance.now();
    response.on('finish', () => app.telemetry.recordResponse(request, response, startedAt));
    try {
      if (await router.handle(app, request, response)) return;
      const path = new URL(request.url ?? '/', 'http://localhost').pathname;
      if (path.startsWith('/api/')) throw new HttpError(404, 'Not found.');
      if (request.method === 'GET' || request.method === 'HEAD') return await serveStatic(path, request, response);
      throw new HttpError(405, 'Method not allowed.');
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 500) console.error(error);
      if (!response.headersSent) sendJson(response, status, { error: status === 500 ? 'Something went wrong.' : (error as Error).message });
    }
  });

  return {
    app,
    server,
    async close() {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await app.pool.close();
      app.telemetry.close();
      db.close();
    },
  };
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

/** Text assets worth compressing: the theme's pattern SVGs shrink by about 85%. */
const COMPRESSIBLE = /^(text\/|image\/svg|application\/(json|manifest))/;
const gzipCache = new Map<string, Buffer>();

/** Serves the built web app, falling back to index.html for client-side routes. */
async function serveStatic(path: string, request: IncomingMessage, response: ServerResponse): Promise<void> {
  const requested = normalize(join(WEB_ROOT, path));
  const isAsset = requested.startsWith(WEB_ROOT) && (await isFile(requested));
  const file = isAsset ? requested : join(WEB_ROOT, 'index.html');
  if (!(await isFile(file))) throw new HttpError(404, 'The web app has not been built. Run `npm run build`.');

  const type = CONTENT_TYPES[extname(file)] ?? 'application/octet-stream';
  // Hashed build assets never change; the HTML shell must always be fresh.
  const cache = isAsset && path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
  let body = await readFile(file);
  const headers: Record<string, string> = { ...securityHeaders(), 'Content-Type': type, 'Cache-Control': cache, Vary: 'Accept-Encoding' };
  if (type.startsWith('text/html')) headers['Content-Security-Policy'] = PAGE_CSP;
  if (COMPRESSIBLE.test(type) && /\bgzip\b/.test(String(request.headers['accept-encoding'] ?? '')) && body.length > 1024) {
    const key = `${file}:${body.length}`;
    let zipped = gzipCache.get(key);
    if (!zipped) {
      zipped = gzipSync(body, { level: 9 });
      gzipCache.set(key, zipped);
    }
    body = zipped;
    headers['Content-Encoding'] = 'gzip';
  }
  response.writeHead(200, headers);
  response.end(request.method === 'HEAD' ? undefined : body);
}

async function isFile(path: string): Promise<boolean> {
  return stat(path).then((info) => info.isFile(), () => false);
}

