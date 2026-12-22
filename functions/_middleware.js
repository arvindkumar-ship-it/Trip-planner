/**
 * Raahgir's front door on Cloudflare Pages. Two jobs, and the app itself is not touched:
 *
 * 1. /api/* is passed to the same backend as before.
 * 2. Every time a person opens a page, that visit is reported to Raahgir's own traffic log
 *    (/app/admin > Traffic), even if they close the tab at once or block tracking scripts.
 *
 * Pictures, fonts and scripts are served by Cloudflare directly and never run this file (web/public/_routes.json).
 */
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|headless|lighthouse|curl|wget|python|axios|node-fetch|go-http|uptime|monitor/i;
const VISITOR = /(?:^|;\s*)rg_vid=(vis_[A-Za-z0-9_-]{10,40})(?:;|$)/;
const COUNTED = /(?:^|;\s*)rg_open=([^;]*)/;

export async function onRequest({ request, env, waitUntil }) {
  const url = new URL(request.url);
  if (url.pathname.startsWith('/api/')) return api(request, env, url, waitUntil);

  const page = await env.ASSETS.fetch(request);
  const shown = shownPath(url.pathname);
  if (!shown || !isPersonOpeningPage(request, page)) return page;

  const cookies = request.headers.get('cookie') ?? '';
  const known = cookies.match(VISITOR)?.[1];
  const visitor = known ?? newVisitorId();
  waitUntil(report(request, env, url, shown, known ? cookies : `${cookies ? cookies + '; ' : ''}rg_vid=${visitor}`));

  const response = new Response(page.body, page);
  if (!known) response.headers.append('set-cookie', `rg_vid=${visitor}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`);
  // The app reports its first page view too. This note lets api() skip that one, so nobody is counted twice.
  response.headers.append('set-cookie', `rg_open=${encodeURIComponent(shown)}; Path=/api/track; HttpOnly; Secure; SameSite=Lax; Max-Age=30`);
  return response;
}

/** The path as the app itself reports it (web/src/App.tsx): no share tokens or trip ids, and not the admin console. */
function shownPath(pathname) {
  const clean = pathname.replace(/\/$/, '') || '/';
  if (clean.startsWith('/app/admin')) return null;
  return clean.replace(/^\/s\/.+/, '/s/:token').replace(/^\/app\/trips\/(?!new$).+/, '/app/trips/:id').slice(0, 200);
}

function isPersonOpeningPage(request, page) {
  return request.method === 'GET' && page.status === 200 && (page.headers.get('content-type') ?? '').includes('text/html')
    && request.headers.get('sec-fetch-dest') === 'document' // sent by real browsers, not by link previews or crawlers
    && !/prefetch|prerender/.test(request.headers.get('sec-purpose') ?? '')
    && !BOT.test(request.headers.get('user-agent') ?? 'bot');
}

const newVisitorId = () => 'vis_' + btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12)))).replace(/\+/g, '-').replace(/\//g, '_');

/** Headers for the backend: the visitor's real address and place, always overwritten so they cannot be made up. */
function backendHeaders(request) {
  const headers = new Headers(request.headers), cf = request.cf ?? {};
  headers.set('x-forwarded-for', request.headers.get('cf-connecting-ip') ?? '');
  for (const [name, value] of [['x-vercel-ip-country', cf.country], ['x-vercel-ip-country-region', cf.region], ['x-vercel-ip-city', cf.city]]) {
    if (value) headers.set(name, encodeURIComponent(value)); else headers.delete(name);
  }
  return headers;
}

/** Tells the backend about one opened page. Tried twice; a failure never affects the visitor. */
async function report(request, env, url, shown, cookie) {
  const headers = backendHeaders(request);
  headers.set('cookie', cookie); headers.set('content-type', 'application/json'); headers.set('x-raahgir-csrf', '1');
  for (const name of ['origin', 'if-none-match', 'if-modified-since', 'content-length']) headers.delete(name);
  const body = JSON.stringify({ path: shown, referrer: ownReferrer(request, url) });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(new URL('/api/track', env.BACKEND), { method: 'POST', headers, body });
      if (res.status < 500) return;
    } catch {}
    await new Promise((done) => setTimeout(done, 3000));
  }
  console.error('Visit not recorded, backend asleep or down:', shown);
}
const ownReferrer = (request, url) => { const from = request.headers.get('referer') ?? ''; return from.startsWith(url.origin) ? '' : from; };

async function api(request, env, url, waitUntil) {
  let body = request.body;
  if (url.pathname === '/api/track' && request.method === 'POST') {
    body = await request.text();
    const opened = (request.headers.get('cookie') ?? '').match(COUNTED)?.[1];
    if (opened !== undefined) {
      let path; try { path = JSON.parse(body).path; } catch {}
      const headers = { 'cache-control': 'no-store', 'set-cookie': 'rg_open=; Path=/api/track; Max-Age=0; Secure; HttpOnly' };
      if (path === decodeURIComponent(opened)) return Response.json({ ok: true }, { headers }); // already counted when the page opened
    }
  }
  const headers = backendHeaders(request), target = new URL(url.pathname + url.search, env.BACKEND);
  // The backend refuses writes from other sites. Calls from our own page are ours; any other Origin is passed on and refused.
  if (headers.get('origin') === url.origin) headers.set('origin', target.origin);
  try {
    const answer = fetch(target, { method: request.method, headers, body, redirect: 'manual' });
    if (url.pathname === '/api/track') waitUntil(answer.catch(() => {})); // finishes even if the tab is closed
    return await answer;
  } catch (error) {
    console.error('Backend not reachable:', error.message);
    return Response.json({ error: 'The server is starting. Please try again in a minute.' }, { status: 503, headers: { 'cache-control': 'no-store', 'retry-after': '30' } });
  }
}
