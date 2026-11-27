import { findCity } from '@raahgir/catalog';
import { config } from './config';
import { HttpError } from './http';
import { publicCatalog } from './plans';
import { parsePlanRequest } from './requests';
import { Reply, Router, SESSION_COOKIE, type Ctx } from './router';
import { limits } from './security';
import * as accounts from './services/accounts';
import * as billing from './services/billing';
import * as platform from './services/platform';
import * as trips from './services/trips';
import { listCities, nextQuestion } from './api';
import { normalizeEmail } from './util';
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

const role = (value: unknown, field: string) => v.oneOf(value, field, ['admin', 'planner', 'viewer'] as const);
const depthOf = (value: unknown) => v.depth(value, 'depth');

export function buildRouter(): Router {
  const r = new Router();

  /* ---------------- Public ---------------- */

  r.add('GET', '/api/health', 'public', () => ({ ok: true }));
  r.add('GET', '/api/config', 'public', () => ({ payments: config.payments.mode, razorpayKeyId: config.payments.mode === 'razorpay' ? config.payments.keyId : null }));
  r.add('GET', '/api/pricing', 'public', () => publicCatalog());
  r.add('GET', '/api/cities', 'public', () => listCities());
  r.add('POST', '/api/taste/next', 'public', async (ctx) => nextQuestion(await ctx.body()));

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
    const revoked = await accounts.changePassword(ctx.db, ctx.who, v.password(json.currentPassword, 'currentPassword'), v.password(json.newPassword, 'newPassword'), ctx.ip);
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
    await accounts.deleteAccount(ctx.db, ctx.who, v.password(json.password, 'password'), ctx.ip);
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

  r.add('GET', '/api/admin/overview', 'user', (ctx) => platform.adminOverview(ctx.db, ctx.who));
  r.add('GET', '/api/admin/workspaces', 'user', (ctx) => platform.adminWorkspaces(ctx.db, ctx.who, (ctx.url.searchParams.get('q') ?? '').slice(0, 80)));
  r.add('POST', '/api/admin/workspaces/:id/state', 'user', async (ctx) => {
    const json = v.object(await ctx.body(), 'body');
    platform.adminSetWorkspaceState(ctx.db, ctx.who, ctx.params.id!, v.oneOf(json.state, 'state', ['active', 'suspended'] as const), ctx.ip);
    return { ok: true };
  });
  r.add('GET', '/api/admin/outbox', 'user', (ctx) => platform.adminOutbox(ctx.db, ctx.who));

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
