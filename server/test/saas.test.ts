import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { AddressInfo } from 'node:net';

process.env.NODE_ENV = 'test';
process.env.RAAHGIR_ADMIN_EMAILS = 'ops@raahgir.test';
process.env.RAAHGIR_PAYMENTS = 'demo';
process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test';
process.env.RAAHGIR_LOG_MAIL = '0';
process.env.RAAHGIR_RATE_LIMIT = 'off';
process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_SECRET = 'test-secret';

const { createApp } = await import('../src/app');
const { hmacSha256Hex } = await import('../src/util');
const { reservePlanRun, refundPlanRun, usageOf } = await import('../src/services/billing');

const instance = createApp(':memory:', 1);
let base = '';

before(async () => {
  await new Promise<void>((resolve) => instance.server.listen(0, resolve));
  base = `http://127.0.0.1:${(instance.server.address() as AddressInfo).port}`;
});
after(() => instance.close());

/** A browser-like client with a cookie jar and the CSRF header. */
class Client {
  cookie = '';
  async call<T = any>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: T; headers: Headers }> {
    const response = await fetch(base + path, {
      method,
      headers: { 'x-raahgir-csrf': '1', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(this.cookie ? { cookie: this.cookie } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0]!;
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Non-JSON (calendar export).
    }
    return { status: response.status, body: parsed as T, headers: response.headers };
  }
}

const draft = (overrides: Record<string, unknown> = {}) => ({
  cityId: 'jaipur',
  startDate: '2026-12-18',
  days: 1,
  dayStart: '08:30',
  dayEnd: '20:00',
  mustSee: [],
  exclude: [],
  depth: 'standard',
  members: [
    { key: 'a', name: 'Dadi', ageBand: 'senior', mobility: 'limited', pace: 'relaxed', vegetarian: true, heatTolerance: 0.2, crowdTolerance: 0.3, feelings: { spiritual: 'like' }, comparisons: [] },
    { key: 'b', name: 'Riya', ageBand: 'teen', mobility: 'full', pace: 'packed', vegetarian: true, heatTolerance: 0.7, crowdTolerance: 0.7, feelings: { photography: 'like' }, comparisons: [] },
  ],
  ...overrides,
});

async function signedUp(email: string, name = 'Arvind Kumar') {
  const client = new Client();
  const response = await client.call('POST', '/api/auth/signup', { name, email, password: 'jaipur-trip-2026' });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return { client, me: response.body };
}

describe('accounts', () => {
  it('signs up, keeps the session in an HttpOnly cookie, and signs in again', async () => {
    const { client, me } = await signedUp('arvind@example.com');
    assert.equal(me.workspace.kind, 'personal');
    assert.equal(me.workspace.role, 'owner');
    assert.equal(me.entitlement.planId, 'free');
    assert.match(client.cookie, /^rg_session=/);

    const again = await client.call('GET', '/api/me');
    assert.equal(again.body.user.email, 'arvind@example.com');

    await client.call('POST', '/api/auth/logout');
    assert.equal((await client.call('GET', '/api/me')).status, 401);

    const fresh = new Client();
    assert.equal((await fresh.call('POST', '/api/auth/login', { email: 'ARVIND@example.com', password: 'wrong-password-1' })).status, 401);
    assert.equal((await fresh.call('POST', '/api/auth/login', { email: 'ARVIND@example.com', password: 'jaipur-trip-2026' })).status, 200);
  });

  it('refuses weak passwords and duplicate emails', async () => {
    const client = new Client();
    assert.equal((await client.call('POST', '/api/auth/signup', { name: 'X', email: 'weak@example.com', password: 'short' })).status, 400);
    await signedUp('dupe@example.com');
    const dupe = await client.call('POST', '/api/auth/signup', { name: 'X', email: 'Dupe@example.com', password: 'another-long-pass' });
    assert.equal(dupe.status, 409);
  });

  it('rejects cookie-authenticated writes without the CSRF header or from another origin', async () => {
    const { client } = await signedUp('csrf@example.com');
    const noHeader = await fetch(`${base}/api/trips`, { method: 'POST', headers: { cookie: client.cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ draft: draft() }) });
    assert.equal(noHeader.status, 403);
    const foreign = await client.call('POST', '/api/trips', { draft: draft() }, { origin: 'https://evil.example' });
    assert.equal(foreign.status, 403);
  });

  it('changing the password signs out every other device', async () => {
    const { client } = await signedUp('devices@example.com');
    const phone = new Client();
    await phone.call('POST', '/api/auth/login', { email: 'devices@example.com', password: 'jaipur-trip-2026' });
    assert.equal((await phone.call('GET', '/api/me')).status, 200);
    const changed = await client.call('POST', '/api/me/password', { currentPassword: 'jaipur-trip-2026', newPassword: 'amber-fort-morning' });
    assert.equal(changed.body.revokedSessions, 1);
    assert.equal((await phone.call('GET', '/api/me')).status, 401);
    assert.equal((await client.call('GET', '/api/me')).status, 200);
  });
});

describe('trips and plans', () => {
  it('saves a trip, plans it, versions it, shares it read-only, and exports nothing private', async () => {
    const { client } = await signedUp('family@example.com');
    const created = await client.call('POST', '/api/trips', { draft: draft() });
    assert.equal(created.status, 201);
    const tripId = created.body.id;

    const planned = await client.call('POST', `/api/trips/${tripId}/plan`, { depth: 'standard' });
    assert.equal(planned.status, 200, JSON.stringify(planned.body));
    assert.equal(planned.body.version, 1);

    const detail = await client.call('GET', `/api/trips/${tripId}`);
    assert.equal(detail.status, 200, JSON.stringify(detail.body));
    assert.equal(detail.body.versions.length, 1);
    assert.ok(detail.body.plan.days[0].items.length > 0);
    assert.ok(detail.body.trip.summary.stops > 0);

    const link = await client.call('POST', `/api/trips/${tripId}/share`, {});
    const shared = await new Client().call('GET', `/api/share/${link.body.token}`);
    assert.equal(shared.status, 200);
    assert.deepEqual(Object.keys(shared.body.travellers[0]).sort(), ['ageBand', 'name']);
    assert.equal(shared.body.brand, null);

    await client.call('DELETE', `/api/trips/${tripId}/share/${link.body.id}`);
    assert.equal((await new Client().call('GET', `/api/share/${link.body.token}`)).status, 404);

    // Calendar export is a paid feature.
    assert.equal((await client.call('GET', `/api/trips/${tripId}/calendar.ics`)).status, 402);
  });

  it('never shows one workspace’s trip to another account', async () => {
    const { client: owner } = await signedUp('owner@example.com');
    const { client: stranger } = await signedUp('stranger@example.com');
    const trip = await owner.call('POST', '/api/trips', { draft: draft() });
    assert.equal((await stranger.call('GET', `/api/trips/${trip.body.id}`)).status, 404);
    assert.equal((await stranger.call('PATCH', `/api/trips/${trip.body.id}`, { title: 'mine now' })).status, 404);
  });

  it('enforces plan limits before spending any CPU', async () => {
    const { client } = await signedUp('limits@example.com');
    const trip = await client.call('POST', '/api/trips', { draft: draft({ days: 4 }) });
    const refused = await client.call('POST', `/api/trips/${trip.body.id}/plan`, { depth: 'standard' });
    assert.equal(refused.status, 402);
    assert.equal(refused.body.code, 'upgrade_required');

    const short = await client.call('POST', '/api/trips', { draft: draft() });
    const deep = await client.call('POST', `/api/trips/${short.body.id}/plan`, { depth: 'deep' });
    assert.equal(deep.status, 402);
    assert.equal(deep.body.code, 'quota_exceeded');
  });
});

describe('quotas', () => {
  it('reserves atomically, stops at the limit, and refunds to the right bucket', async () => {
    const { me } = await signedUp('quota@example.com');
    const db = instance.app.db;
    const who = { workspaceId: me.workspace.id, userId: me.user.id, apiKeyId: null };
    const runs = [];
    for (let i = 0; i < 8; i++) {
      const run = reservePlanRun(db, who, 'standard', null);
      runs.push(run);
      db.run("UPDATE plan_runs SET status = 'done' WHERE id = ?", [run.id]); // free plan runs one at a time
    }
    assert.throws(() => reservePlanRun(db, who, 'standard', null), /used all 8 plans/);
    assert.equal(usageOf(db, me.workspace.id).standard.used, 8);

    const pending = (() => {
      db.run("UPDATE usage_counters SET used = 7 WHERE workspace_id = ? AND metric = 'standard'", [me.workspace.id]);
      return reservePlanRun(db, who, 'standard', null);
    })();
    refundPlanRun(db, pending.id);
    refundPlanRun(db, pending.id); // idempotent
    assert.equal(usageOf(db, me.workspace.id).standard.used, 7);
  });
});

describe('billing', () => {
  it('demo checkout upgrades the workspace, and a Trip pass adds deep credits', async () => {
    const { client } = await signedUp('payer@example.com');
    const order = await client.call('POST', '/api/billing/orders', { product: 'plan:yatri:month' });
    assert.equal(order.status, 201);
    assert.equal(order.body.amountPaise, 29_900);
    assert.equal(order.body.gateway, 'demo');
    await client.call('POST', '/api/billing/demo-complete', { orderId: order.body.orderId });
    const again = await client.call('POST', '/api/billing/demo-complete', { orderId: order.body.orderId });
    assert.equal(again.status, 200); // applying twice is harmless
    const me = await client.call('GET', '/api/me');
    assert.equal(me.body.entitlement.planId, 'yatri');
    assert.equal(me.body.usage.deep.limit, 20);

    const pass = await client.call('POST', '/api/billing/orders', { product: 'deep-pack' });
    await client.call('POST', '/api/billing/demo-complete', { orderId: pass.body.orderId });
    assert.equal((await client.call('GET', '/api/me')).body.usage.deepCredits, 5);

    const billing = await client.call('GET', '/api/billing');
    assert.equal(billing.body.orders.length, 2);
    assert.match(billing.body.orders[0].invoiceNumber, /^RG-\d{6}-/);

    assert.equal((await client.call('POST', '/api/billing/orders', { product: 'plan:agency:month' })).status, 400);
  });

  it('accepts only correctly signed webhooks, each event once', async () => {
    const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_x', order_id: 'order_unknown', amount: 100, currency: 'INR', status: 'captured' } } } });
    const send = (signature: string, id: string) => fetch(`${base}/api/billing/webhook`, { method: 'POST', headers: { 'x-razorpay-signature': signature, 'x-razorpay-event-id': id }, body });
    assert.equal((await send('bad', 'evt_1')).status, 400);
    const signature = hmacSha256Hex('whsec_test', body);
    assert.deepEqual(await (await send(signature, 'evt_1')).json(), { status: 'ok' });
    assert.deepEqual(await (await send(signature, 'evt_1')).json(), { status: 'duplicate' });
  });
});

describe('agency workspaces', () => {
  it('invites with roles, enforces seats and permissions, and serves the API with keys', async () => {
    const { client: owner } = await signedUp('agent@travels.test', 'Meera Travels');
    const agency = await owner.call('POST', '/api/workspaces', { name: 'Meera Travels' });
    assert.equal(agency.body.workspace.kind, 'agency');

    // Free agency workspace: one seat, so inviting needs an upgrade.
    assert.equal((await owner.call('POST', '/api/workspace/invitations', { email: 'viewer@travels.test', role: 'viewer' })).status, 402);
    const order = await owner.call('POST', '/api/billing/orders', { product: 'plan:agency:month' });
    await owner.call('POST', '/api/billing/demo-complete', { orderId: order.body.orderId });

    const invite = await owner.call('POST', '/api/workspace/invitations', { email: 'viewer@travels.test', role: 'viewer' });
    assert.equal(invite.status, 201);
    const token = new URL(invite.body.inviteUrl).searchParams.get('token')!;
    const preview = await new Client().call('GET', `/api/invitations/${token}`);
    assert.equal(preview.body.workspaceName, 'Meera Travels');

    const viewer = new Client();
    const joined = await viewer.call('POST', '/api/auth/signup', { name: 'Vik', email: 'viewer@travels.test', password: 'hawa-mahal-sunset', inviteToken: token });
    assert.equal(joined.status, 201, JSON.stringify(joined.body));
    assert.equal(joined.body.workspace.name, 'Meera Travels');
    assert.equal(joined.body.workspace.role, 'viewer');
    assert.equal((await viewer.call('POST', '/api/trips', { draft: draft() })).status, 403);

    const branded = await owner.call('PATCH', '/api/workspace', { brandName: 'Meera Travels Jaipur', brandColor: '#3f4a7d' });
    assert.equal(branded.status, 200);

    const key = await owner.call('POST', '/api/workspace/api-keys', { name: 'CRM' });
    assert.match(key.body.secret, /^rgk_/);
    const api = (method: string, path: string, body?: unknown) =>
      fetch(base + path, { method, headers: { Authorization: `Bearer ${key.body.secret}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const made = await api('POST', '/api/v1/trips', { title: 'Sharma family', clientName: 'Sharma', draft: draft(), plan: 'standard' });
    assert.equal(made.status, 201);
    const madeBody = (await made.json()) as { trip: { id: string }; version: number };
    assert.equal(madeBody.version, 1);
    assert.equal((await api('GET', '/api/v1/trips')).status, 200);

    await owner.call('DELETE', `/api/workspace/api-keys/${key.body.id}`);
    assert.equal((await api('GET', '/api/v1/trips')).status, 401);

    const audit = await owner.call('GET', '/api/workspace/audit');
    const actions = audit.body.entries.map((entry: { action: string }) => entry.action);
    for (const action of ['billing.paid', 'member.invited', 'member.joined', 'api_key.created', 'trip.planned', 'api_key.revoked']) assert.ok(actions.includes(action), action);
  });
});

describe('platform admin', () => {
  it('is invisible to ordinary users and works for configured admins', async () => {
    const { client: user } = await signedUp('regular@example.com');
    assert.equal((await user.call('GET', '/api/admin/overview')).status, 404);
    const { client: ops } = await signedUp('ops@raahgir.test', 'Ops');
    const overview = await ops.call('GET', '/api/admin/overview');
    assert.equal(overview.status, 200);
    assert.ok(overview.body.totals.users > 3);
  });
});

describe('account deletion', () => {
  it('erases personal data and blocks the old session', async () => {
    const { client } = await signedUp('leaving@example.com');
    await client.call('POST', '/api/trips', { draft: draft() });
    const exported = await client.call('GET', '/api/me/export');
    assert.equal(exported.body.trips.length, 1);
    assert.equal((await client.call('POST', '/api/me/delete', { password: 'nope-nope-nope' })).status, 400);
    assert.equal((await client.call('POST', '/api/me/delete', { password: 'jaipur-trip-2026' })).status, 200);
    assert.equal((await client.call('GET', '/api/me')).status, 401);
    assert.equal((await new Client().call('POST', '/api/auth/login', { email: 'leaving@example.com', password: 'jaipur-trip-2026' })).status, 401);
  });
});

describe('operator console', () => {
  it('records visitors and signups, and shows who came from where', async () => {
    const visitor = new Client();
    const geo = { 'x-vercel-ip-country': 'IN', 'x-vercel-ip-city': 'Jaipur', 'user-agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36', 'x-forwarded-for': '1.2.3.4' };
    assert.equal((await visitor.call('POST', '/api/track', { path: '/pricing?utm=x', referrer: 'https://www.google.com/search?q=jaipur' }, geo)).status, 200);
    const signup = await visitor.call('POST', '/api/auth/signup', { name: 'Meera Shah', email: 'meera@example.com', password: 'jaipur-trip-2026' }, geo);
    assert.equal(signup.status, 201);

    const ops = new Client();
    assert.equal((await ops.call('POST', '/api/auth/login', { email: 'ops@raahgir.test', password: 'jaipur-trip-2026' })).status, 200);
    const list = await ops.call('GET', '/api/admin/users?q=meera');
    assert.equal(list.status, 200);
    const meera = list.body.items.find((u: any) => u.email === 'meera@example.com');
    assert.equal(meera.source, 'google.com');
    assert.equal(meera.signupLocation, 'Jaipur, IN');
    assert.match(meera.device, /Chrome on Android/);

    const detail = await ops.call('GET', `/api/admin/users/${meera.id}`);
    assert.equal(detail.body.user.email, 'meera@example.com');
    assert.ok(detail.body.workspaces.length >= 1);
    assert.ok(detail.body.activity.some((a: any) => a.action === 'account.created'));
  });

  it('shows live traffic, trips, revenue and traffic breakdowns to admins only', async () => {
    const { client: user } = await signedUp('planner1@example.com');
    const trip = await user.call('POST', '/api/trips', { draft: draft() });
    assert.equal(trip.status, 201);
    await user.call('POST', `/api/trips/${trip.body.id}/plan`, { depth: 'standard' });

    const ops = new Client();
    assert.equal((await ops.call('POST', '/api/auth/login', { email: 'ops@raahgir.test', password: 'jaipur-trip-2026' })).status, 200);
    const live = await ops.call('GET', '/api/admin/live');
    assert.equal(live.status, 200);
    assert.ok(live.body.today.signups >= 2);
    assert.equal(live.body.series.length, 60);
    assert.ok(live.body.online.signedIn >= 1);

    const trips = await ops.call('GET', '/api/admin/trips');
    assert.ok(trips.body.items.some((t: any) => t.owner.email === 'planner1@example.com' && t.versions === 1));
    const traffic = await ops.call('GET', '/api/admin/traffic?hours=24');
    assert.ok(traffic.body.totals.requests > 5);
    assert.ok(traffic.body.routes.some((r: any) => r.route === 'POST /api/trips/:id/plan'));
    assert.ok(traffic.body.referrers.some((r: any) => r.source === 'google.com'));
    assert.equal((await ops.call('GET', '/api/admin/overview?days=7')).body.funnel.planned >= 1, true);
    assert.equal((await ops.call('GET', '/api/admin/revenue')).status, 200);
    const csv = await ops.call('GET', '/api/admin/export?kind=users');
    assert.equal(csv.status, 200);
    assert.match(String(csv.body), /meera@example.com/);

    for (const path of ['live', 'users', 'trips', 'traffic', 'requests', 'access', 'audit', 'revenue', 'overview']) {
      assert.equal((await user.call('GET', `/api/admin/${path}`)).status, 404, path);
    }
  });

  it('disabling a user signs them out everywhere and blocks sign-in until restored', async () => {
    const { client: user, me } = await signedUp('revoked@example.com');
    const ops = new Client();
    await ops.call('POST', '/api/auth/login', { email: 'ops@raahgir.test', password: 'jaipur-trip-2026' });
    assert.equal((await user.call('GET', '/api/me')).status, 200);

    assert.equal((await ops.call('POST', `/api/admin/users/${me.user.id}/disable`, { reason: 'abuse' })).status, 200);
    assert.equal((await user.call('GET', '/api/me')).status, 401);
    const blocked = await new Client().call('POST', '/api/auth/login', { email: 'revoked@example.com', password: 'jaipur-trip-2026' });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, 'account_disabled');
    assert.equal((await ops.call('GET', '/api/admin/access')).body.disabled.some((u: any) => u.email === 'revoked@example.com'), true);

    assert.equal((await ops.call('POST', `/api/admin/users/${me.user.id}/enable`, {})).status, 200);
    assert.equal((await new Client().call('POST', '/api/auth/login', { email: 'revoked@example.com', password: 'jaipur-trip-2026' })).status, 200);
    const audit = await ops.call('GET', '/api/admin/audit?action=admin.');
    assert.ok(audit.body.items.some((a: any) => a.action === 'admin.user_disabled'));

    const self = await ops.call('GET', '/api/me');
    assert.equal((await ops.call('POST', `/api/admin/users/${self.body.user.id}/disable`, {})).status, 400);
  });

  it('grants credits and plans, and revokes sessions, keys and share links', async () => {
    const { client: user, me } = await signedUp('granted@example.com');
    const ops = new Client();
    await ops.call('POST', '/api/auth/login', { email: 'ops@raahgir.test', password: 'jaipur-trip-2026' });
    const workspaceId = me.workspace.id;

    assert.equal((await ops.call('POST', `/api/admin/workspaces/${workspaceId}/credits`, { credits: 5 })).status, 200);
    assert.equal((await ops.call('POST', `/api/admin/workspaces/${workspaceId}/credits`, { credits: -50 })).status, 400);
    assert.equal((await ops.call('POST', `/api/admin/workspaces/${workspaceId}/plan`, { planId: 'yatri', days: 10 })).status, 200);
    const mine = await user.call('GET', '/api/me');
    assert.equal(mine.body.usage.deepCredits, 5);
    assert.equal(mine.body.entitlement.planId, 'yatri');

    const trip = await user.call('POST', '/api/trips', { draft: draft() });
    assert.equal((await user.call('POST', `/api/trips/${trip.body.id}/plan`, { depth: 'standard' })).status, 200);
    const share = await user.call('POST', `/api/trips/${trip.body.id}/share`, {});
    assert.equal(share.status, 201, JSON.stringify(share.body));
    const access = (await ops.call('GET', '/api/admin/access')).body;
    const link = access.shares.find((s: any) => s.creatorEmail === 'granted@example.com');
    assert.ok(link);
    assert.equal((await ops.call('DELETE', `/api/admin/shares/${link.id}`)).status, 200);
    assert.equal((await new Client().call('GET', `/api/share/${share.body.token}`)).status, 404);

    assert.equal((await ops.call('POST', `/api/admin/users/${me.user.id}/revoke-sessions`, {})).body.revoked >= 1, true);
    assert.equal((await user.call('GET', '/api/me')).status, 401);
  });

  it('lets owner admins add and remove operators, and nobody else', async () => {
    const { client: helper, me } = await signedUp('helper@example.com', 'Helper Person');
    const ops = new Client();
    await ops.call('POST', '/api/auth/login', { email: 'ops@raahgir.test', password: 'jaipur-trip-2026' });
    assert.equal((await helper.call('GET', '/api/admin/live')).status, 404);

    assert.equal((await ops.call('POST', '/api/admin/admins', { email: 'helper@example.com' })).status, 201);
    assert.equal((await helper.call('GET', '/api/admin/live')).status, 200);
    assert.equal((await helper.call('GET', '/api/me')).body.user.isPlatformAdmin, true);
    // An added operator cannot add or remove operators, nor disable one.
    const { client: third } = await signedUp('third@example.com');
    assert.equal((await helper.call('POST', '/api/admin/admins', { email: 'third@example.com' })).status, 403);
    assert.equal((await ops.call('POST', `/api/admin/users/${me.user.id}/disable`, {})).status, 400);

    assert.equal((await ops.call('DELETE', `/api/admin/admins/${me.user.id}`)).status, 200);
    assert.equal((await helper.call('GET', '/api/admin/live')).status, 404);
    assert.equal((await third.call('GET', '/api/admin/live')).status, 404);
  });
});

/* ------------------------------------------------------------------------------------------
 * Sign in with Google. Google's token endpoint is faked; everything else is the real server.
 * ---------------------------------------------------------------------------------------- */

const realFetch = globalThis.fetch;
let nextGoogleToken: { status: number; body: unknown } | null = null;
let lastTokenRequest: URLSearchParams | null = null;
globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
  if (String(input).startsWith('https://oauth2.googleapis.com/token')) {
    lastTokenRequest = new URLSearchParams(String(init?.body));
    const answer = nextGoogleToken ?? { status: 400, body: { error: 'invalid_grant' } };
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { 'Content-Type': 'application/json' } });
  }
  return realFetch(input, init);
}) as typeof fetch;

const fakeIdToken = (claims: Record<string, unknown>) => {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const payload = { iss: 'https://accounts.google.com', aud: process.env.GOOGLE_CLIENT_ID, exp: Math.floor(Date.now() / 1000) + 3600, email_verified: true, ...claims };
  return `${part({ alg: 'RS256' })}.${part(payload)}.signature`;
};

/** A browser that does not follow redirects, so each hop can be inspected. */
class Browser {
  jar = new Map<string, string>();
  async get(path: string) {
    const cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const response = await realFetch(base + path, { redirect: 'manual', headers: cookie ? { cookie } : {} });
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(';');
      const [name, ...rest] = pair!.split('=');
      const value = rest.join('=');
      if (attrs.some((a) => /max-age=0/i.test(a)) || value === '') this.jar.delete(name!);
      else this.jar.set(name!, value);
    }
    return { status: response.status, location: response.headers.get('location') ?? '' };
  }
  api(method: string, path: string, body?: unknown) {
    const client = new Client();
    client.cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    return client.call(method, path, body);
  }
}

/** Runs start → (Google) → callback and returns where the callback sent the browser. */
async function googleLogin(browser: Browser, claims: Record<string, unknown>, options: { next?: string; tamperState?: boolean; tokenStatus?: number } = {}) {
  const start = await browser.get(`/api/auth/google/start${options.next ? `?next=${encodeURIComponent(options.next)}` : ''}`);
  assert.equal(start.status, 302);
  const state = new URL(start.location).searchParams.get('state')!;
  nextGoogleToken = { status: options.tokenStatus ?? 200, body: options.tokenStatus && options.tokenStatus !== 200 ? { error: 'invalid_grant' } : { id_token: fakeIdToken(claims) } };
  return browser.get(`/api/auth/google/callback?code=abc&state=${options.tamperState ? 'forged' : state}`);
}

describe('sign in with Google', () => {
  it('is advertised in /api/config and starts a PKCE authorization-code flow', async () => {
    assert.equal((await new Client().call('GET', '/api/config')).body.google, true);
    const browser = new Browser();
    const start = await browser.get('/api/auth/google/start');
    assert.equal(start.status, 302);
    const url = new URL(start.location);
    assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
    assert.equal(url.searchParams.get('client_id'), process.env.GOOGLE_CLIENT_ID);
    assert.equal(url.searchParams.get('response_type'), 'code');
    assert.equal(url.searchParams.get('scope'), 'openid email profile');
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
    assert.ok(url.searchParams.get('code_challenge'));
    assert.match(url.searchParams.get('redirect_uri')!, /\/api\/auth\/google\/callback$/);
    assert.ok(browser.jar.has('rg_oauth'));
  });

  it('creates an account on first sign-in: verified, personal workspace, free plan, no password', async () => {
    const browser = new Browser();
    const done = await googleLogin(browser, { sub: 'g-1', email: 'Meera.Sharma@Gmail.com', name: 'Meera Sharma' }, { next: '/app/trips/new' });
    assert.equal(done.status, 302);
    assert.equal(done.location, '/auth/google/done?next=%2Fapp%2Ftrips%2Fnew');
    assert.equal(lastTokenRequest!.get('grant_type'), 'authorization_code');
    assert.ok(lastTokenRequest!.get('code_verifier'));
    assert.ok(!browser.jar.has('rg_oauth'), 'the one-time cookie is cleared');

    const me = (await browser.api('GET', '/api/me')).body;
    assert.equal(me.user.email, 'meera.sharma@gmail.com');
    assert.equal(me.user.emailVerified, true);
    assert.equal(me.user.hasPassword, false);
    assert.equal(me.user.googleLinked, true);
    assert.equal(me.workspace.kind, 'personal');
    assert.equal(me.entitlement.planId, 'free');
  });

  it('signs the same person into the same account next time, even if their Google email changed', async () => {
    const first = await googleLogin(new Browser(), { sub: 'g-2', email: 'ravi@gmail.com', name: 'Ravi' });
    assert.equal(first.status, 302);
    const again = new Browser();
    const done = await googleLogin(again, { sub: 'g-2', email: 'ravi.new@gmail.com', name: 'Ravi' });
    assert.equal(done.location, '/auth/google/done?next=%2Fapp');
    assert.equal((await again.api('GET', '/api/me')).body.user.email, 'ravi@gmail.com');
  });

  it('refuses a forged state, a denial, a failed exchange, a wrong audience and an unverified email', async () => {
    const cases: Array<[string, Awaited<ReturnType<typeof googleLogin>>]> = [
      ['google_state', await googleLogin(new Browser(), { sub: 'x1', email: 'a@gmail.com' }, { tamperState: true })],
      ['google_failed', await googleLogin(new Browser(), { sub: 'x2', email: 'b@gmail.com' }, { tokenStatus: 400 })],
      ['google_failed', await googleLogin(new Browser(), { sub: 'x3', email: 'c@gmail.com', aud: 'someone-elses-client' })],
      ['google_failed', await googleLogin(new Browser(), { sub: 'x4', email: 'd@gmail.com', exp: 1 })],
      ['google_unverified', await googleLogin(new Browser(), { sub: 'x5', email: 'e@gmail.com', email_verified: false })],
    ];
    for (const [code, result] of cases) assert.equal(result.location, `/login?error=${code}`);

    const denied = new Browser();
    await denied.get('/api/auth/google/start');
    assert.equal((await denied.get('/api/auth/google/callback?error=access_denied')).location, '/login?error=google_denied');
    // A callback with no cookie at all (someone else's link) is refused too.
    assert.equal((await new Browser().get('/api/auth/google/callback?code=abc&state=whatever')).location, '/login?error=google_state');
    assert.equal((await new Client().call('POST', '/api/auth/login', { email: 'e@gmail.com', password: 'whatever-123' })).status, 401);
  });

  it('never redirects off-site after sign-in', async () => {
    for (const [index, next] of ['//evil.example', 'https://evil.example', '/\\evil.example'].entries()) {
      const done = await googleLogin(new Browser(), { sub: `open-${index}`, email: `open${index}@gmail.com`, name: 'Open Redirect' }, { next });
      assert.equal(done.location, '/auth/google/done?next=%2Fapp%3Fwelcome%3D1', next);
    }
  });

  it('links an existing, verified password account without touching its password', async () => {
    const { client } = await signedUp('verified@example.com');
    const user = instance.app.db.one<{ id: string }>("SELECT id FROM users WHERE email = 'verified@example.com'")!;
    instance.app.db.run("UPDATE users SET email_verified_at = '2026-01-01T00:00:00.000Z' WHERE id = ?", [user.id]);
    const browser = new Browser();
    await googleLogin(browser, { sub: 'g-link-1', email: 'verified@example.com', name: 'Arvind' });
    assert.equal((await browser.api('GET', '/api/me')).body.user.googleLinked, true);
    assert.equal((await new Client().call('POST', '/api/auth/login', { email: 'verified@example.com', password: 'jaipur-trip-2026' })).status, 200);
    assert.equal((await client.call('GET', '/api/me')).status, 200, 'their other sessions stay');
  });

  it('linking an UNVERIFIED password account wipes that password and its sessions (pre-registration takeover)', async () => {
    const { client: attacker } = await signedUp('victim@gmail.com', 'Attacker');
    const browser = new Browser();
    await googleLogin(browser, { sub: 'g-victim', email: 'victim@gmail.com', name: 'Real Victim' });
    assert.equal((await new Client().call('POST', '/api/auth/login', { email: 'victim@gmail.com', password: 'jaipur-trip-2026' })).status, 401);
    assert.equal((await attacker.call('GET', '/api/me')).status, 401, 'the registrant’s session is gone');
    assert.equal((await browser.api('GET', '/api/me')).body.user.email, 'victim@gmail.com');
  });

  it('lets a Google-only account set a first password, and delete itself by typing its email', async () => {
    const browser = new Browser();
    await googleLogin(browser, { sub: 'g-pw', email: 'nopass@gmail.com', name: 'No Pass' });
    assert.equal((await browser.api('POST', '/api/me/password', { newPassword: 'short' })).status, 400);
    const set = await browser.api('POST', '/api/me/password', { newPassword: 'a-long-first-password' });
    assert.equal(set.status, 200, JSON.stringify(set.body));
    assert.equal((await new Client().call('POST', '/api/auth/login', { email: 'nopass@gmail.com', password: 'a-long-first-password' })).status, 200);

    const gone = new Browser();
    await googleLogin(gone, { sub: 'g-del', email: 'bye@gmail.com', name: 'Bye' });
    assert.equal((await gone.api('POST', '/api/me/delete', { confirmEmail: 'wrong@gmail.com' })).status, 400);
    assert.equal((await gone.api('POST', '/api/me/delete', { confirmEmail: 'BYE@gmail.com' })).status, 200);
    // The same Google account can come back and starts fresh.
    const back = new Browser();
    await googleLogin(back, { sub: 'g-del', email: 'bye@gmail.com', name: 'Bye' });
    assert.equal((await back.api('GET', '/api/me')).status, 200);
  });
});
