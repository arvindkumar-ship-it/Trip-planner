import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { AddressInfo } from 'node:net';

process.env.NODE_ENV = 'test';
process.env.RAAHGIR_ADMIN_EMAILS = 'ops@raahgir.test';
process.env.RAAHGIR_PAYMENTS = 'demo';
process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test';
process.env.RAAHGIR_LOG_MAIL = '0';
process.env.RAAHGIR_RATE_LIMIT = 'off';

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
    assert.ok(overview.body.users > 3);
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
