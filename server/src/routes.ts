import { findCity, type ReplanChange } from '@raahgir/catalog';
import { config } from './config';
import { HttpError } from './http';
import { exchangeCode, googleEnabled, startGoogleFlow } from './google';
import { publicCatalog } from './plans';
import { parsePlanRequest } from './requests';
import { Reply, Router, SESSION_COOKIE, STREAMED, type Ctx } from './router';
import { limits } from './security';
import * as accounts from './services/accounts';
import * as admin from './services/admin';
import * as billing from './services/billing';
import * as platform from './services/platform';
import * as itineraries from './services/itineraries';
import * as trips from './services/trips';
import * as geo from './services/geo';
import * as live from './services/live';
import * as jobs from './services/jobs';
import { createHash } from 'node:crypto';
import { BUDGETS, sanitizeDraft } from './draft';
import { listCities, nextQuestion } from './api';
import { normalizeEmail, parseJson } from './util';
import { VISITOR_COOKIE, geoOf, referrerHost, visitorOf } from './telemetry';
import * as v from './validation';

/** Every HTTP endpoint, grouped as the product is: auth, me, workspace, billing, trips, family, admin, API v1. */

const SESSION_SECONDS = 30 * 86_400;

function sessionPayload(ctx: Ctx) {
  const { user, workspace, role, isPlatformAdmin } = ctx.who;
  const entitlement = billing.entitlementOf(ctx.db, workspace.id);
  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      homeCity: user.home_city,
      bio: user.bio,
      defaultVegetarian: Boolean(user.default_vegetarian),
      marketingOptIn: Boolean(user.marketing_opt_in),
      emailVerified: Boolean(user.email_verified_at),
      hasPassword: accounts.hasPassword(user),
      googleLinked: Boolean(user.google_sub),
      createdAt: user.created_at,
      isPlatformAdmin,
    },
    workspace: {
      id: workspace.id,
      name: workspace.name,
      kind: workspace.kind,
      state: workspace.state,
      role,
      brandName: workspace.brand_name,
      brandColor: workspace.brand_color,
      supportPhone: workspace.support_phone,
    },
    workspaces: accounts.listMyWorkspaces(ctx.db, user.id).map((w) => ({ id: w.id, name: w.name, kind: w.kind, role: w.role, planId: w.plan_id })),
    entitlement: { planId: entitlement.plan.id, planName: entitlement.plan.name, interval: entitlement.interval, periodEnd: entitlement.periodEnd, limits: entitlement.plan.limits },
    usage: billing.usageOf(ctx.db, workspace.id),
  };
}

function startSession(ctx: Ctx, userId: string, workspaceId: string) {
  const token = accounts.createSession(ctx.db, userId, workspaceId, ctx.userAgent, ctx.ip);
  ctx.setCookie(SESSION_COOKIE, token, SESSION_SECONDS);
  ctx.principal = accounts.resolveSession(ctx.db, token);
}


/** Remembers where a new account came from: network, place, device and the site that sent them. */
function stampSignup(ctx: Ctx, userId: string) {
  ctx.app.telemetry.flush();
  const visitor = ctx.cookies[VISITOR_COOKIE];
  const first = visitor ? ctx.db.one<{ referrer: string | null }>("SELECT referrer FROM request_log WHERE visitor_id = ? AND kind = 'page' ORDER BY id LIMIT 1", [visitor]) : undefined;
  const geo = geoOf(ctx.req);
  ctx.db.run('UPDATE users SET signup_ip = ?, signup_ua = ?, signup_country = ?, signup_city = ?, signup_ref = ?, last_ip = ?, last_country = ?, last_city = ?, last_seen_at = ? WHERE id = ?', [
    ctx.ip, ctx.userAgent.slice(0, 300), geo.country, geo.city, first?.referrer ?? null, ctx.ip, geo.country, geo.city, new Date().toISOString(), userId,
  ]);
}


/** Same-site paths only, and no backslash tricks ("/\evil.com" is read as "//evil.com" by browsers). */
const safeNext = (value: unknown, fallback = '/app') =>
  typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && value.length <= 300 ? value : fallback;

const OAUTH_COOKIE = 'rg_oauth';
const redirect = (to: string) => new Reply(302, '', 'text/plain; charset=utf-8', { Location: to });

const role = (value: unknown, field: string) => v.oneOf(value, field, ['admin', 'planner', 'viewer'] as const);
const depthOf = (value: unknown) => v.depth(value, 'depth');

/** A phone's position report. The name shown is the traveller's from the trip, never one the phone makes up. */
function positionOf(body: unknown, memberKeys: Map<string, string>): Omit<live.Position, 'at'> {
  const json = v.object(body, 'body');
  const memberKey = v.string(json.memberKey, 'memberKey', 80);
  const name = memberKeys.get(memberKey);
  if (!name) throw new HttpError(400, 'Choose who you are from the trip’s travellers.');
  const point = geo.parsePoint(json, 'position');
  return {
    memberKey,
    name,
    lat: point.lat,
    lng: point.lng,
    accuracy: v.number(json.accuracy ?? 50, 'accuracy', 0, 100_000),
    heading: json.heading === undefined || json.heading === null ? null : v.number(json.heading, 'heading', 0, 360),
    speed: json.speed === undefined || json.speed === null ? null : v.number(json.speed, 'speed', 0, 100),
  };
}

export function buildRouter(): Router {
  const r = new Router();

  /* ---------------- Public ---------------- */

  r.add('GET', '/api/health', 'public', () => ({ ok: true }));
  r.add('GET', '/api/config', 'public', () => ({ google: googleEnabled(), payments: config.payments.mode, razorpayKeyId: config.payments.mode === 'razorpay' ? config.payments.keyId : null }));
  r.add('GET', '/api/pricing', 'public', () => publicCatalog());
  r.add('GET', '/api/cities', 'public', () => listCities());
  r.add('POST', '/api/taste/next', 'public', async (ctx) => nextQuestion(await ctx.body()));

  /** The web app reports each page view here: it is served from a CDN, so the API never sees it otherwise. */
  r.add('POST', '/api/track', 'public', async (ctx) => {
    limits.track.hit(`track:${ctx.ip}`, 'Too many page views reported.');
    const json = v.object(await ctx.body(), 'body');
    const visitor = visitorOf(ctx.cookies);
    if (visitor.cookie) ctx.setCookie(VISITOR_COOKIE, visitor.id, 365 * 86_400);
    const path = v.string(json.path, 'path', 200).replace(/[?#].*$/, '');
    const referrer = referrerHost(typeof json.referrer === 'string' ? json.referrer : null, new URL(config.publicUrl).host);
    const principal = ctx.cookies[SESSION_COOKIE] ? accounts.resolveSession(ctx.db, ctx.cookies[SESSION_COOKIE]!) : null;
    ctx.app.telemetry.record({
      at: new Date().toISOString(), kind: 'page', userId: principal?.user.id ?? null, workspaceId: principal?.workspace.id ?? null, apiKeyId: null, visitorId: visitor.id,
      method: 'GET', route: 'page', path, status: 200, ms: 0, bytes: 0, ip: ctx.ip, ua: ctx.userAgent.slice(0, 300) || null, referrer, ...geoOf(ctx.req), internal: false,
    });
    return { ok: true };
  });

  /** "Try it without an account": standard depth, short trips, a few per hour per visitor. */
  r.add('POST', '/api/plans', 'optional', async (ctx) => {
    limits.anonymousPlan.hit(`plan:${ctx.ip}`, 'You have tried a few plans already. Create a free account to keep planning and save your trips.');
    const json = v.object(await ctx.body(), 'body');
    const city = findCity(v.string(json.cityId, 'cityId', 40));
    if (!city) throw new HttpError(404, 'Unknown city.');
    const { trip } = parsePlanRequest({ ...json, depth: 'standard' }, city);
    if (trip.days > 3) throw new HttpError(402, 'Trying without an account plans up to 3 days. Create a free account for more.', 'signup_required');
    return ctx.app.pool.plan(trip, 'standard');
  });

  r.add('GET', '/api/share/:token', 'public', (ctx) => {
    limits.sharedView.hit(`share:${ctx.ip}`);
    return trips.sharedTrip(ctx.db, v.string(ctx.params.token, 'token', 64));
  });

  r.add('GET', '/api/share/:token/itinerary', 'public', (ctx) => {
    limits.sharedView.hit(`share:${ctx.ip}`);
    return itineraries.sharedItinerary(ctx.db, v.string(ctx.params.token, 'token', 64));
  });

  /* ---------------- Maps and live data (free outside services, labelled honestly) ---------------- */

  r.add('POST', '/api/geo/route', 'optional', async (ctx) => {
    limits.geo.hit(`geo:${ctx.ip}`, 'Too many map requests. Wait a few minutes.');
    const json = v.object(await ctx.body(), 'body');
    const points = v.list(json.points, 'points', 25, (entry, field) => geo.parsePoint(entry, field));
    const profile = json.profile === undefined ? 'driving' : v.oneOf(json.profile, 'profile', ['driving', 'walking'] as const);
    return geo.routeOf(ctx.db, points, profile);
  });

  r.add('GET', '/api/geo/weather', 'optional', (ctx) => {
    limits.geo.hit(`geo:${ctx.ip}`, 'Too many map requests. Wait a few minutes.');
    const q = ctx.url.searchParams;
    const point = geo.parsePointText(`${q.get('lat')},${q.get('lng')}`, 'lat,lng');
    const dates = (q.get('dates') ?? '').split(',').filter(Boolean).slice(0, 21).map((date) => v.date(date, 'dates'));
    if (dates.length === 0) throw new HttpError(400, 'dates must list at least one date.');
    const cityId = q.get('cityId') ?? undefined;
    return geo.weatherOf(ctx.db, point, dates, cityId && findCity(cityId) ? cityId : undefined);
  });

  r.add('GET', '/api/geo/traffic', 'optional', (ctx) => {
    limits.geo.hit(`geo:${ctx.ip}`, 'Too many map requests. Wait a few minutes.');
    const q = ctx.url.searchParams;
    const minutes = q.get('minutes');
    return geo.trafficOf(
      ctx.db,
      geo.parsePointText(q.get('from'), 'from'),
      geo.parsePointText(q.get('to'), 'to'),
      v.date(q.get('date') ?? geo.todayInIndia(), 'date'),
      v.integer(Number(q.get('hour') ?? 12), 'hour', 0, 23),
      minutes === null ? undefined : v.integer(Number(minutes), 'minutes', 0, 24 * 60),
      q.get('cityId') ?? undefined,
    );
  });

  r.add('GET', '/api/photos', 'optional', async (ctx) => {
    limits.geo.hit(`geo:${ctx.ip}`, 'Too many photo requests. Wait a few minutes.');
    const ids = (ctx.url.searchParams.get('ids') ?? '').split(',').filter(Boolean).slice(0, 40);
    const width = v.integer(Number(ctx.url.searchParams.get('w') ?? 1200), 'w', 200, 2000);
    return new Reply(200, { photos: await geo.photosOf(ctx.db, ids, width) }, 'application/json; charset=utf-8', { 'Cache-Control': 'public, max-age=86400' });
  });

  r.add('GET', '/api/hotels', 'optional', (ctx) => {
    limits.geo.hit(`geo:${ctx.ip}`, 'Too many hotel searches. Wait a few minutes.');
    const q = ctx.url.searchParams;
    const checkin = v.date(q.get('checkin'), 'checkin');
    const checkout = v.date(q.get('checkout'), 'checkout');
    if (checkout <= checkin) throw new HttpError(400, 'checkout must be after checkin.');
    return geo.hotelsOf(ctx.db, v.string(q.get('cityId'), 'cityId', 40), checkin, checkout, v.integer(Number(q.get('adults') ?? 2), 'adults', 1, 12), v.oneOf(q.get('budget') ?? 'comfortable', 'budget', BUDGETS));
  });

  r.add('GET', '/api/crowd/:placeId', 'optional', (ctx) => {
    limits.geo.hit(`geo:${ctx.ip}`, 'Too many requests. Wait a few minutes.');
    return geo.crowdOf(ctx.db, v.string(ctx.params.placeId, 'placeId', 60), v.date(ctx.url.searchParams.get('date') ?? geo.todayInIndia(), 'date'));
  });

  /** "See your three routes" before signing up. Nothing is saved. */
  r.add('POST', '/api/try/options', 'optional', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    const draft = sanitizeDraft(json.draft);
    // The job id (96 random bits) is what lets a visitor read their preview back; behind a proxy the
    // address a request comes from can change between calls, so it cannot be the key.
    const owner = 'preview';
    const dedupe = `preview:${createHash('sha256').update(`${ctx.ip}:${JSON.stringify(draft)}`).digest('base64url')}`;
    // Asking again for a preview already being planned (a reload) is not another preview.
    if (!(json.async === true && jobs.findJob(owner, dedupe))) {
      limits.previewOptions.hit(`preview:${ctx.ip}`, 'You have previewed a few trips already. Create a free account to keep planning and save your trips.');
    }
    if (json.async !== true) return itineraries.previewOptions(ctx.app.pool, draft);
    return new Reply(202, jobs.startJob(owner, dedupe, () => itineraries.previewOptions(ctx.app.pool, draft)));
  });

  r.add('GET', '/api/try/options/:jobId', 'optional', (ctx) => jobs.readJob('preview', v.string(ctx.params.jobId, 'jobId', 60)));

  /* Live trip day through a share link: a family member's phone needs no account. */
  const sharedTrip = (ctx: Ctx) => {
    limits.sharedView.hit(`share:${ctx.ip}`);
    return itineraries.tripOfShareToken(ctx.db, v.string(ctx.params.token, 'token', 64));
  };
  r.add('GET', '/api/share/:token/live', 'public', (ctx) => live.status(sharedTrip(ctx).tripId));
  r.add('GET', '/api/share/:token/live/stream', 'public', (ctx) => {
    live.stream(sharedTrip(ctx).tripId, ctx.res);
    return STREAMED;
  });
  r.add('POST', '/api/share/:token/live', 'public', async (ctx) => {
    limits.live.hit(`live:${ctx.ip}`, 'Your phone is sending its position too often.');
    const { tripId, memberKeys } = sharedTrip(ctx);
    return live.report(tripId, positionOf(await ctx.body(), memberKeys));
  });
  r.add('POST', '/api/share/:token/live/leave', 'public', async (ctx) => {
    const { tripId } = sharedTrip(ctx);
    return live.leave(tripId, v.string(v.object(await ctx.body(), 'body').memberKey, 'memberKey', 80));
  });

  /* ---------------- Auth ---------------- */

  r.add('POST', '/api/auth/signup', 'public', async (ctx) => {
    limits.signup.hit(`signup:${ctx.ip}`);
    const json = v.object(await ctx.body(), 'body');
    const { user, workspace } = await accounts.signup(
      ctx.db,
      {
        name: v.string(json.name, 'name', 60),
        email: v.email(json.email, 'email'),
        password: v.password(json.password, 'password'),
        marketingOptIn: v.optionalBoolean(json.marketingOptIn, 'marketingOptIn') ?? false,
        inviteToken: json.inviteToken === undefined ? undefined : v.string(json.inviteToken, 'inviteToken', 100),
      },
      ctx.ip,
    );
    startSession(ctx, user.id, workspace.id);
    stampSignup(ctx, user.id);
    return new Reply(201, sessionPayload(ctx));
  });

  r.add('POST', '/api/auth/login', 'public', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    const email = normalizeEmail(v.email(json.email, 'email'));
    limits.login.hit(`login:${ctx.ip}:${email}`);
    limits.login.hit(`login-ip:${ctx.ip}`, 'Too many sign-in attempts from this network. Wait 15 minutes.');
    const user = await accounts.authenticate(ctx.db, email, v.password(json.password, 'password'));
    limits.login.reset(`login:${ctx.ip}:${email}`);
    const workspace = accounts.personalWorkspace(ctx.db, user.id);
    if (!workspace) throw new HttpError(403, 'This account has no workspace. Contact support.');
    startSession(ctx, user.id, workspace.id);
    accounts.audit(ctx.db, { workspaceId: null, userId: user.id, action: 'account.signed_in', meta: { device: ctx.userAgent.slice(0, 120) }, ip: ctx.ip });
    return sessionPayload(ctx);
  });

  /* "Sign in with Google": authorization code + PKCE, all on the server. The browser just follows redirects. */

  r.add('GET', '/api/auth/google/start', 'public', (ctx) => {
    limits.oauth.hit(`google:${ctx.ip}`);
    if (!googleEnabled()) return redirect('/login?error=google_off');
    const flow = startGoogleFlow();
    // Empty when absent or unsafe, so the callback can pick the right default (new accounts get ?welcome=1).
    const next = safeNext(ctx.url.searchParams.get('next'), '');
    ctx.setCookie(OAUTH_COOKIE, Buffer.from(JSON.stringify({ state: flow.state, verifier: flow.verifier, next })).toString('base64url'), 10 * 60);
    return redirect(flow.url);
  });

  r.add('GET', '/api/auth/google/callback', 'public', async (ctx) => {
    limits.oauth.hit(`google:${ctx.ip}`);
    const failTo = (code: string) => redirect(`/login?error=${encodeURIComponent(code)}`);
    ctx.setCookie(OAUTH_COOKIE, '', 0); // single use, whatever happens next
    if (!googleEnabled()) return failTo('google_off');
    if (ctx.url.searchParams.get('error')) return failTo('google_denied');

    let saved: { state?: string; verifier?: string; next?: string } = {};
    try {
      saved = JSON.parse(Buffer.from(ctx.cookies[OAUTH_COOKIE] ?? '', 'base64url').toString('utf8')) as typeof saved;
    } catch {
      // Missing or damaged cookie: handled below.
    }
    const state = ctx.url.searchParams.get('state');
    const code = ctx.url.searchParams.get('code');
    if (!saved.state || !saved.verifier || !state || state !== saved.state || !code) return failTo('google_state');

    try {
      const profile = await exchangeCode(code, saved.verifier);
      const { user, workspace, created } = accounts.signInWithGoogle(ctx.db, profile, ctx.ip);
      startSession(ctx, user.id, workspace.id);
      if (created) stampSignup(ctx, user.id);
      // The page finishes the job in the browser (it may hold a plan tried before sign-up), then goes on to `next`.
      return redirect(`/auth/google/done?next=${encodeURIComponent(safeNext(saved.next, created ? '/app?welcome=1' : '/app'))}`);
    } catch (error) {
      if (!(error instanceof HttpError)) console.error(error);
      return failTo(error instanceof HttpError && error.code ? error.code : 'google_failed');
    }
  });

  r.add('POST', '/api/auth/logout', 'optional', (ctx) => {
    if (ctx.principal?.sessionId) accounts.revokeSession(ctx.db, ctx.principal.sessionId);
    ctx.setCookie(SESSION_COOKIE, '', 0);
    return { ok: true };
  });

  r.add('POST', '/api/auth/forgot', 'public', async (ctx) => {
    limits.recovery.hit(`forgot:${ctx.ip}`);
    const json = v.object(await ctx.body(), 'body');
    accounts.requestPasswordReset(ctx.db, v.email(json.email, 'email'), ctx.ip);
    return { ok: true, message: 'If an account exists for that email, a reset link is on its way.' };
  });

  r.add('POST', '/api/auth/reset', 'public', async (ctx) => {
    limits.recovery.hit(`reset:${ctx.ip}`);
    const json = v.object(await ctx.body(), 'body');
    await accounts.resetPassword(ctx.db, v.string(json.token, 'token', 100), v.password(json.password, 'password'), ctx.ip);
    return { ok: true };
  });

  r.add('POST', '/api/auth/verify-email', 'public', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    accounts.verifyEmail(ctx.db, v.string(json.token, 'token', 100));
    return { ok: true };
  });

  r.add('GET', '/api/invitations/:token', 'public', (ctx) => accounts.invitationPreview(ctx.db, v.string(ctx.params.token, 'token', 100)));

  r.add('POST', '/api/invitations/:token/accept', 'user', (ctx) => {
    const workspace = accounts.acceptInvitation(ctx.db, ctx.who.user, v.string(ctx.params.token, 'token', 100), ctx.ip);
    accounts.switchWorkspace(ctx.db, ctx.who, workspace.id);
    ctx.principal = accounts.resolveSession(ctx.db, ctx.cookies[SESSION_COOKIE]!);
    return sessionPayload(ctx);
  });

  /* ---------------- Me: profile, security, data ---------------- */

  r.add('GET', '/api/me', 'user', (ctx) => sessionPayload(ctx));

  r.add('PATCH', '/api/me', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    const phone = v.optionalText(json.phone, 'phone', 20);
    if (phone && !/^\+?[0-9 -]{8,16}$/.test(phone)) throw new HttpError(400, 'phone must look like +91 98765 43210.');
    accounts.updateProfile(ctx.db, ctx.who.user.id, {
      name: json.name === undefined ? undefined : v.string(json.name, 'name', 60),
      phone,
      homeCity: v.optionalText(json.homeCity, 'homeCity', 60),
      bio: v.optionalText(json.bio, 'bio', 280),
      defaultVegetarian: v.optionalBoolean(json.defaultVegetarian, 'defaultVegetarian'),
      marketingOptIn: v.optionalBoolean(json.marketingOptIn, 'marketingOptIn'),
    });
    ctx.principal = { ...ctx.who, user: accounts.findUser(ctx.db, ctx.who.user.id)! };
    return sessionPayload(ctx);
  });

  r.add('POST', '/api/me/password', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    const current = accounts.hasPassword(ctx.who.user) ? v.password(json.currentPassword, 'currentPassword') : '';
    const revoked = await accounts.changePassword(ctx.db, ctx.who, current, v.password(json.newPassword, 'newPassword'), ctx.ip);
    return { ok: true, revokedSessions: revoked };
  });

  r.add('POST', '/api/me/resend-verification', 'user', (ctx) => {
    limits.recovery.hit(`verify:${ctx.who.user.id}`);
    if (!ctx.who.user.email_verified_at) accounts.issueVerification(ctx.db, ctx.who.user);
    return { ok: true };
  });

  r.add('GET', '/api/me/sessions', 'user', (ctx) => accounts.listSessions(ctx.db, ctx.who.user.id, ctx.who.sessionId));

  r.add('DELETE', '/api/me/sessions/:id', 'user', (ctx) => {
    const session = accounts.listSessions(ctx.db, ctx.who.user.id, ctx.who.sessionId).find((s) => s.id === ctx.params.id);
    if (!session) throw new HttpError(404, 'Session not found.');
    accounts.revokeSession(ctx.db, session.id);
    return { ok: true };
  });

  r.add('POST', '/api/me/sessions/revoke-others', 'user', (ctx) => ({ revoked: accounts.revokeOtherSessions(ctx.db, ctx.who.user.id, ctx.who.sessionId) }));

  r.add('GET', '/api/me/export', 'user', (ctx) => {
    accounts.audit(ctx.db, { workspaceId: null, userId: ctx.who.user.id, action: 'account.exported', ip: ctx.ip });
    return new Reply(200, accounts.exportAccount(ctx.db, ctx.who), 'application/json; charset=utf-8', {
      'Content-Disposition': 'attachment; filename="raahgir-my-data.json"',
    });
  });

  r.add('POST', '/api/me/delete', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    const confirmation = accounts.hasPassword(ctx.who.user) ? v.password(json.password, 'password') : v.string(json.confirmEmail, 'confirmEmail', 254);
    await accounts.deleteAccount(ctx.db, ctx.who, confirmation, ctx.ip);
    ctx.setCookie(SESSION_COOKIE, '', 0);
    return { ok: true };
  });

  /* ---------------- Workspaces, members, invitations ---------------- */

  r.add('POST', '/api/workspaces', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    const workspace = accounts.createAgency(ctx.db, ctx.who, v.string(json.name, 'name', 80), ctx.ip);
    accounts.switchWorkspace(ctx.db, ctx.who, workspace.id);
    ctx.principal = accounts.resolveSession(ctx.db, ctx.cookies[SESSION_COOKIE]!);
    return new Reply(201, sessionPayload(ctx));
  });

  r.add('POST', '/api/workspaces/switch', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    accounts.switchWorkspace(ctx.db, ctx.who, v.string(json.workspaceId, 'workspaceId', 40));
    ctx.principal = accounts.resolveSession(ctx.db, ctx.cookies[SESSION_COOKIE]!);
    return sessionPayload(ctx);
  });

  r.add('PATCH', '/api/workspace', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    const brandColor = v.optionalText(json.brandColor, 'brandColor', 7);
    if (brandColor && !/^#[0-9a-fA-F]{6}$/.test(brandColor)) throw new HttpError(400, 'brandColor must be a colour like #9b2f1f.');
    const wantsBrand = json.brandName !== undefined || json.brandColor !== undefined || json.supportPhone !== undefined;
    if (wantsBrand && !billing.entitlementOf(ctx.db, ctx.who.workspace.id).plan.limits.branding) {
      throw new HttpError(402, 'Your own brand on shared itineraries is part of the Agency plan.', 'upgrade_required');
    }
    accounts.updateWorkspace(
      ctx.db,
      ctx.who,
      {
        name: json.name === undefined ? undefined : v.string(json.name, 'name', 80),
        brandName: v.optionalText(json.brandName, 'brandName', 80),
        brandColor,
        supportPhone: v.optionalText(json.supportPhone, 'supportPhone', 20),
      },
      ctx.ip,
    );
    ctx.principal = { ...ctx.who, workspace: accounts.findWorkspace(ctx.db, ctx.who.workspace.id)! };
    return sessionPayload(ctx);
  });

  r.add('DELETE', '/api/workspace', 'user', (ctx) => {
    accounts.deleteWorkspace(ctx.db, ctx.who, ctx.ip);
    ctx.principal = accounts.resolveSession(ctx.db, ctx.cookies[SESSION_COOKIE]!);
    return sessionPayload(ctx);
  });

  r.add('GET', '/api/workspace/members', 'user', (ctx) => {
    accounts.requirePermission(ctx.who, 'trips.read');
    return accounts.listMembers(ctx.db, ctx.who.workspace.id);
  });

  r.add('POST', '/api/workspace/invitations', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    const seats = billing.entitlementOf(ctx.db, ctx.who.workspace.id).plan.limits.seats;
    return new Reply(201, accounts.invite(ctx.db, ctx.who, v.email(json.email, 'email'), role(json.role, 'role'), seats, ctx.ip));
  });

  r.add('DELETE', '/api/workspace/invitations/:id', 'user', (ctx) => accounts.revokeInvitation(ctx.db, ctx.who, ctx.params.id!, ctx.ip));

  r.add('PATCH', '/api/workspace/members/:userId', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    accounts.changeRole(ctx.db, ctx.who, ctx.params.userId!, role(json.role, 'role'), ctx.ip);
    return accounts.listMembers(ctx.db, ctx.who.workspace.id);
  });

  r.add('DELETE', '/api/workspace/members/:userId', 'user', (ctx) => {
    accounts.removeMember(ctx.db, ctx.who, ctx.params.userId!, ctx.ip);
    return { ok: true };
  });

  r.add('POST', '/api/workspace/transfer', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    accounts.transferOwnership(ctx.db, ctx.who, v.string(json.userId, 'userId', 40), ctx.ip);
    ctx.principal = accounts.resolveSession(ctx.db, ctx.cookies[SESSION_COOKIE]!);
    return sessionPayload(ctx);
  });

  r.add('GET', '/api/workspace/audit', 'user', (ctx) => {
    const before = ctx.url.searchParams.get('before');
    return platform.listAudit(ctx.db, ctx.who, before ? Number(before) : null);
  });

  r.add('GET', '/api/workspace/api-keys', 'user', (ctx) => platform.listApiKeys(ctx.db, ctx.who));
  r.add('POST', '/api/workspace/api-keys', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    return new Reply(201, platform.createApiKey(ctx.db, ctx.who, v.string(json.name, 'name', 60), ctx.ip));
  });
  r.add('DELETE', '/api/workspace/api-keys/:id', 'user', (ctx) => platform.revokeApiKey(ctx.db, ctx.who, ctx.params.id!, ctx.ip));

  /* ---------------- Billing ---------------- */

  r.add('GET', '/api/billing', 'user', (ctx) => {
    accounts.requirePermission(ctx.who, 'trips.read');
    const entitlement = billing.entitlementOf(ctx.db, ctx.who.workspace.id);
    return {
      planId: entitlement.plan.id,
      interval: entitlement.interval,
      periodEnd: entitlement.periodEnd,
      usage: billing.usageOf(ctx.db, ctx.who.workspace.id),
      orders: accounts.can(ctx.who, 'billing.manage') ? billing.listOrders(ctx.db, ctx.who.workspace.id) : [],
      canManage: accounts.can(ctx.who, 'billing.manage'),
      payments: config.payments.mode,
      catalog: publicCatalog(),
    };
  });

  r.add('POST', '/api/billing/orders', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    return new Reply(201, await billing.createOrder(ctx.db, ctx.who, v.string(json.product, 'product', 40), ctx.ip));
  });

  r.add('POST', '/api/billing/verify', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    return billing.verifyCheckout(
      ctx.db,
      ctx.who,
      { orderId: v.string(json.orderId, 'orderId', 60), paymentId: v.string(json.paymentId, 'paymentId', 60), signature: v.string(json.signature, 'signature', 128) },
      ctx.ip,
    );
  });

  r.add('POST', '/api/billing/demo-complete', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    return billing.completeDemoOrder(ctx.db, ctx.who, v.string(json.orderId, 'orderId', 60), ctx.ip);
  });

  r.add('POST', '/api/billing/webhook', 'webhook', async (ctx) => {
    const signature = ctx.req.headers['x-razorpay-signature'];
    const eventId = ctx.req.headers['x-razorpay-event-id'];
    return billing.handleWebhook(ctx.db, await ctx.raw(), typeof signature === 'string' ? signature : undefined, typeof eventId === 'string' ? eventId : undefined);
  });

  /* ---------------- Trips ---------------- */

  r.add('GET', '/api/trips', 'user', (ctx) =>
    trips.listTrips(ctx.db, ctx.who, { archived: ctx.url.searchParams.get('archived') === '1', query: (ctx.url.searchParams.get('q') ?? '').slice(0, 80) }),
  );

  r.add('POST', '/api/trips', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    return new Reply(201, trips.createTrip(ctx.db, ctx.who, { title: v.optionalText(json.title, 'title', 100) ?? undefined, clientName: v.optionalText(json.clientName, 'clientName', 80), draft: json.draft }, ctx.ip));
  });

  r.add('GET', '/api/trips/:id', 'user', (ctx) => {
    const version = ctx.url.searchParams.get('version');
    return trips.getTrip(ctx.db, ctx.who, ctx.params.id!, version ? v.integer(Number(version), 'version', 1, 100_000) : undefined);
  });

  r.add('PATCH', '/api/trips/:id', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    return trips.updateTrip(ctx.db, ctx.who, ctx.params.id!, { title: v.optionalText(json.title, 'title', 100) ?? undefined, clientName: v.optionalText(json.clientName, 'clientName', 80), draft: json.draft }, ctx.ip);
  });

  r.add('DELETE', '/api/trips/:id', 'user', (ctx) => trips.deleteTrip(ctx.db, ctx.who, ctx.params.id!, ctx.ip));

  r.add('POST', '/api/trips/:id/archive', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    trips.setArchived(ctx.db, ctx.who, ctx.params.id!, v.boolean(json.archived, 'archived'), ctx.ip);
    return { ok: true };
  });

  r.add('POST', '/api/trips/:id/duplicate', 'user', (ctx) => new Reply(201, trips.duplicateTrip(ctx.db, ctx.who, ctx.params.id!, ctx.ip)));

  r.add('POST', '/api/trips/:id/plan', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    const result = await trips.runPlan(ctx.db, ctx.app.pool, ctx.who, ctx.params.id!, depthOf(json.depth), ctx.ip);
    return { version: result.version, source: result.source };
  });

  r.add('GET', '/api/trips/:id/calendar.ics', 'user', (ctx) =>
    new Reply(200, trips.calendarOf(ctx.db, ctx.who, ctx.params.id!), 'text/calendar; charset=utf-8', { 'Content-Disposition': 'attachment; filename="raahgir-trip.ics"' }),
  );

  r.add('GET', '/api/trips/:id/itinerary', 'user', (ctx) => {
    const version = ctx.url.searchParams.get('version');
    return itineraries.getItinerary(ctx.db, ctx.who, ctx.params.id!, version ? v.integer(Number(version), 'version', 1, 100_000) : undefined);
  });

  r.add('POST', '/api/trips/:id/itinerary/options', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    const cityIds = json.cityIds === undefined ? undefined : v.list(json.cityIds, 'cityIds', 6, (entry, field) => v.string(entry, field, 40));
    if (json.async !== true) return itineraries.planOptions(ctx.db, ctx.app.pool, ctx.who, ctx.params.id!, cityIds, ctx.ip);
    // Planning a long trip can outlast the web proxy's two minutes: start it and let the app ask for it.
    const trip = trips.loadTrip(ctx.db, ctx.who, ctx.params.id!);
    const who = ctx.who;
    const state = jobs.startJob(`ws:${who.workspace.id}`, `options:${trip.id}:${JSON.stringify(cityIds ?? null)}`, () => itineraries.planOptions(ctx.db, ctx.app.pool, who, trip.id, cityIds, ctx.ip));
    return new Reply(202, state);
  });

  r.add('GET', '/api/trips/:id/itinerary/options/:jobId', 'user', (ctx) => {
    trips.loadTrip(ctx.db, ctx.who, ctx.params.id!);
    return jobs.readJob(`ws:${ctx.who.workspace.id}`, v.string(ctx.params.jobId, 'jobId', 60));
  });

  r.add('POST', '/api/trips/:id/itinerary', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    return new Reply(201, itineraries.startItinerary(ctx.db, ctx.who, ctx.params.id!, v.string(json.optionsId, 'optionsId', 80), v.string(json.pace, 'pace', 20), ctx.ip));
  });

  r.add('POST', '/api/trips/:id/itinerary/replan', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    const change = v.object(json.change, 'change');
    const kind = v.oneOf(change.kind, 'change.kind', ['too-packed', 'late-start', 'skip-city'] as const);
    const parsed: ReplanChange =
      kind === 'late-start'
        ? { kind, date: v.date(change.date, 'change.date'), delayMinutes: v.integer(change.delayMinutes, 'change.delayMinutes', 30, 360) }
        : kind === 'skip-city'
          ? { kind, cityId: v.string(change.cityId, 'change.cityId', 40) }
          : { kind };
    return itineraries.requestItineraryReplan(ctx.db, ctx.app.pool, ctx.who, ctx.params.id!, parsed, ctx.ip);
  });

  r.add('POST', '/api/trips/:id/itinerary/replan/:proposalId/approve', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    return itineraries.approveItineraryReplan(ctx.db, ctx.who, ctx.params.id!, ctx.params.proposalId!, v.string(json.alternativeId, 'alternativeId', 10), ctx.ip);
  });

  r.add('POST', '/api/trips/:id/itinerary/replan/:proposalId/reject', 'user', (ctx) => {
    itineraries.rejectItineraryReplan(ctx.db, ctx.who, ctx.params.id!, ctx.params.proposalId!, ctx.ip);
    return { ok: true };
  });

  r.add('POST', '/api/trips/:id/itinerary/reorder', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    return itineraries.reorderItinerary(
      ctx.db,
      ctx.who,
      ctx.params.id!,
      {
        date: v.date(json.date, 'date'),
        order: v.list(json.order, 'order', 60, (entry, field) => v.string(entry, field, 60)),
        commit: json.commit === true,
        baseVersion: json.baseVersion === undefined ? undefined : v.integer(json.baseVersion, 'baseVersion', 1, 100_000),
      },
      ctx.ip,
    );
  });

  r.add('POST', '/api/trips/:id/itinerary/restore', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    return new Reply(201, itineraries.restoreItinerary(ctx.db, ctx.who, ctx.params.id!, v.integer(json.version, 'version', 1, 100_000), ctx.ip));
  });

  /* Live trip day for the trip's own account: the owner turns sharing on and off. */
  r.add('GET', '/api/trips/:id/live', 'user', (ctx) => live.status(trips.loadTrip(ctx.db, ctx.who, ctx.params.id!).id));
  r.add('POST', '/api/trips/:id/live/start', 'user', (ctx) => {
    const trip = trips.loadTrip(ctx.db, ctx.who, ctx.params.id!);
    return live.start(trip.id, ctx.who.user.id);
  });
  r.add('POST', '/api/trips/:id/live/stop', 'user', (ctx) => live.stop(trips.loadTrip(ctx.db, ctx.who, ctx.params.id!).id));
  r.add('GET', '/api/trips/:id/live/stream', 'user', (ctx) => {
    live.stream(trips.loadTrip(ctx.db, ctx.who, ctx.params.id!).id, ctx.res);
    return STREAMED;
  });
  r.add('POST', '/api/trips/:id/live', 'user', async (ctx) => {
    limits.live.hit(`live:${ctx.who.user.id}`, 'Your phone is sending its position too often.');
    const trip = trips.loadTrip(ctx.db, ctx.who, ctx.params.id!);
    const draft = parseJson<{ members?: Array<{ key: string; name: string }> } | null>(trip.draft_json, null);
    return live.report(trip.id, positionOf(await ctx.body(), new Map((draft?.members ?? []).map((member) => [member.key, member.name]))));
  });

  r.add('GET', '/api/trips/:id/itinerary.ics', 'user', (ctx) =>
    new Reply(200, itineraries.itineraryCalendar(ctx.db, ctx.who, ctx.params.id!), 'text/calendar; charset=utf-8', { 'Content-Disposition': 'attachment; filename="raahgir-itinerary.ics"' }),
  );

  r.add('POST', '/api/trips/:id/share', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    const days = json.expiresInDays === undefined || json.expiresInDays === null ? null : v.integer(json.expiresInDays, 'expiresInDays', 1, 365);
    return new Reply(201, trips.createShareLink(ctx.db, ctx.who, ctx.params.id!, days, ctx.ip));
  });

  r.add('DELETE', '/api/trips/:id/share/:linkId', 'user', (ctx) => trips.revokeShareLink(ctx.db, ctx.who, ctx.params.id!, ctx.params.linkId!, ctx.ip));

  r.add('PUT', '/api/trips/:id/feedback', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    const entries = v.list(json.entries, 'entries', 200, (entry, field) => {
      const e = v.object(entry, field);
      return {
        version: v.integer(e.version, `${field}.version`, 1, 100_000),
        placeId: v.string(e.placeId, `${field}.placeId`, 60),
        traveller: v.string(e.traveller, `${field}.traveller`, 40),
        rating: v.integer(e.rating, `${field}.rating`, 1, 5),
        note: v.optionalText(e.note, `${field}.note`, 280) ?? null,
        consent: v.boolean(e.consent, `${field}.consent`),
      };
    });
    trips.saveFeedback(ctx.db, ctx.who, ctx.params.id!, entries, ctx.ip);
    return { ok: true };
  });

  /* ---------------- Family profiles ---------------- */

  r.add('GET', '/api/travellers', 'user', (ctx) => trips.listTravellers(ctx.db, ctx.who));
  r.add('POST', '/api/travellers', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    return new Reply(201, trips.saveTraveller(ctx.db, ctx.who, { relation: v.optionalText(json.relation, 'relation', 40), member: json.member }, ctx.ip));
  });
  r.add('PUT', '/api/travellers/:id', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    return trips.saveTraveller(ctx.db, ctx.who, { id: ctx.params.id, relation: v.optionalText(json.relation, 'relation', 40), member: json.member }, ctx.ip);
  });
  r.add('DELETE', '/api/travellers/:id', 'user', (ctx) => trips.deleteTraveller(ctx.db, ctx.who, ctx.params.id!, ctx.ip));

  /* ---------------- Platform admin ---------------- */

  const int = (value: string | null, fallback: number) => (value !== null && Number.isFinite(Number(value)) ? Number(value) : fallback);
  const param = (ctx: Ctx, name: string, max = 80) => (ctx.url.searchParams.get(name) ?? '').slice(0, max);

  r.add('GET', '/api/admin/live', 'user', (ctx) => admin.live(ctx.db, ctx.who, ctx.app.pool, ctx.app.telemetry));
  r.add('GET', '/api/admin/overview', 'user', (ctx) => admin.overview(ctx.db, ctx.who, int(ctx.url.searchParams.get('days'), 30)));
  r.add('GET', '/api/admin/traffic', 'user', (ctx) => admin.traffic(ctx.db, ctx.who, { hours: int(ctx.url.searchParams.get('hours'), 24), from: param(ctx, 'from', 30), to: param(ctx, 'to', 30) }));
  r.add('GET', '/api/admin/requests', 'user', (ctx) =>
    admin.requests(ctx.db, ctx.who, {
      userId: param(ctx, 'userId', 60),
      visitorId: param(ctx, 'visitorId', 60),
      route: param(ctx, 'route'),
      ip: param(ctx, 'ip', 64),
      status: param(ctx, 'status', 10),
      kind: param(ctx, 'kind', 10),
      includeInternal: ctx.url.searchParams.get('internal') === '1',
      before: ctx.url.searchParams.get('before') ? int(ctx.url.searchParams.get('before'), 0) : null,
    }),
  );
  r.add('GET', '/api/admin/users', 'user', (ctx) => admin.users(ctx.db, ctx.who, { q: param(ctx, 'q'), sort: param(ctx, 'sort', 12), filter: param(ctx, 'filter', 16), page: int(ctx.url.searchParams.get('page'), 0) }));
  r.add('GET', '/api/admin/users/:id', 'user', (ctx) => admin.userDetail(ctx.db, ctx.who, ctx.params.id!));
  r.add('POST', '/api/admin/users/:id/disable', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    admin.setUserDisabled(ctx.db, ctx.who, ctx.params.id!, true, v.optionalText(json.reason, 'reason', 200) ?? null, ctx.ip, config.adminEmails);
    return { ok: true };
  });
  r.add('POST', '/api/admin/users/:id/enable', 'user', (ctx) => {
    admin.setUserDisabled(ctx.db, ctx.who, ctx.params.id!, false, null, ctx.ip, config.adminEmails);
    return { ok: true };
  });
  r.add('POST', '/api/admin/users/:id/revoke-sessions', 'user', (ctx) => admin.revokeUserSessions(ctx.db, ctx.who, ctx.params.id!, ctx.ip));
  r.add('POST', '/api/admin/users/:id/verify-email', 'user', (ctx) => {
    admin.adminVerifyEmail(ctx.db, ctx.who, ctx.params.id!, ctx.ip);
    return { ok: true };
  });
  r.add('POST', '/api/admin/users/:id/send-reset', 'user', (ctx) => {
    admin.adminSendReset(ctx.db, ctx.who, ctx.params.id!, ctx.ip);
    return { ok: true };
  });
  r.add('POST', '/api/admin/users/:id/message', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    admin.adminMessage(ctx.db, ctx.who, ctx.params.id!, v.string(json.subject, 'subject', 120), v.string(json.body, 'body', 2000), ctx.ip);
    return { ok: true };
  });
  r.add('GET', '/api/admin/trips', 'user', (ctx) => admin.trips(ctx.db, ctx.who, { q: param(ctx, 'q'), cityId: param(ctx, 'cityId', 40), page: int(ctx.url.searchParams.get('page'), 0) }));
  r.add('GET', '/api/admin/revenue', 'user', (ctx) => admin.revenue(ctx.db, ctx.who, int(ctx.url.searchParams.get('days'), 30)));
  r.add('GET', '/api/admin/access', 'user', (ctx) => admin.access(ctx.db, ctx.who, config.adminEmails));
  r.add('POST', '/api/admin/admins', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    admin.grantAdmin(ctx.db, ctx.who, v.email(json.email, 'email'), ctx.ip);
    return new Reply(201, { ok: true });
  });
  r.add('DELETE', '/api/admin/admins/:userId', 'user', (ctx) => admin.revokeAdmin(ctx.db, ctx.who, ctx.params.userId!, ctx.ip));
  r.add('DELETE', '/api/admin/sessions/:id', 'user', (ctx) => admin.adminRevokeSession(ctx.db, ctx.who, ctx.params.id!, ctx.ip));
  r.add('DELETE', '/api/admin/api-keys/:id', 'user', (ctx) => admin.adminRevokeKey(ctx.db, ctx.who, ctx.params.id!, ctx.ip));
  r.add('DELETE', '/api/admin/shares/:id', 'user', (ctx) => admin.adminRevokeShare(ctx.db, ctx.who, ctx.params.id!, ctx.ip));
  r.add('DELETE', '/api/admin/invitations/:id', 'user', (ctx) => admin.adminRevokeInvitation(ctx.db, ctx.who, ctx.params.id!, ctx.ip));
  r.add('GET', '/api/admin/audit', 'user', (ctx) => admin.auditFeed(ctx.db, ctx.who, { before: ctx.url.searchParams.get('before') ? int(ctx.url.searchParams.get('before'), 0) : null, action: param(ctx, 'action', 40), userId: param(ctx, 'userId', 60) }));
  r.add('GET', '/api/admin/workspaces', 'user', (ctx) => admin.workspaces(ctx.db, ctx.who, param(ctx, 'q')));
  r.add('POST', '/api/admin/workspaces/:id/state', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    admin.adminSetWorkspaceState(ctx.db, ctx.who, ctx.params.id!, v.oneOf(json.state, 'state', ['active', 'suspended'] as const), ctx.ip);
    return { ok: true };
  });
  r.add('POST', '/api/admin/workspaces/:id/credits', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    admin.adminGrantCredits(ctx.db, ctx.who, ctx.params.id!, v.integer(json.credits, 'credits', -1000, 1000), ctx.ip);
    return { ok: true };
  });
  r.add('POST', '/api/admin/workspaces/:id/plan', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    admin.adminSetPlan(ctx.db, ctx.who, ctx.params.id!, v.oneOf(json.planId, 'planId', ['free', 'yatri', 'agency'] as const), json.days === undefined ? 30 : v.integer(json.days, 'days', 1, 366), ctx.ip);
    return { ok: true };
  });
  r.add('GET', '/api/admin/outbox', 'user', (ctx) => admin.outbox(ctx.db, ctx.who));
  r.add('GET', '/api/admin/export', 'user', (ctx) => {
    const file = admin.exportCsv(ctx.db, ctx.who, param(ctx, 'kind', 12), int(ctx.url.searchParams.get('hours'), 24 * 30), ctx.ip, { from: param(ctx, 'from', 30), to: param(ctx, 'to', 30) });
    return new Reply(200, file.body, 'text/csv; charset=utf-8', { 'Content-Disposition': `attachment; filename="${file.filename}"` });
  });

  /* ---------------- Public API v1 (agency keys) ---------------- */

  r.add('GET', '/api/v1/cities', 'apiKey', () => listCities());
  r.add('GET', '/api/v1/trips', 'apiKey', (ctx) => trips.listTrips(ctx.db, ctx.who, { archived: false, query: (ctx.url.searchParams.get('q') ?? '').slice(0, 80) }));
  r.add('GET', '/api/v1/trips/:id', 'apiKey', (ctx) => {
    const trip = trips.getTrip(ctx.db, ctx.who, ctx.params.id!);
    return { trip: trip.trip, version: trip.version, plan: trip.plan, shareLinks: trip.shareLinks };
  });
  r.add('POST', '/api/v1/trips', 'apiKey', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    const card = trips.createTrip(ctx.db, ctx.who, { title: v.optionalText(json.title, 'title', 100) ?? undefined, clientName: v.optionalText(json.clientName, 'clientName', 80), draft: json.draft }, ctx.ip);
    if (json.plan === undefined || json.plan === false) return new Reply(201, { trip: card });
    const result = await trips.runPlan(ctx.db, ctx.app.pool, ctx.who, card.id, depthOf(json.plan === true ? 'standard' : json.plan), ctx.ip);
    return new Reply(201, { trip: card, version: result.version, plan: result.plan });
  });
  r.add('POST', '/api/v1/trips/:id/plan', 'apiKey', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    const result = await trips.runPlan(ctx.db, ctx.app.pool, ctx.who, ctx.params.id!, depthOf(json.depth), ctx.ip);
    return { version: result.version, plan: result.plan };
  });

  return r;
}
