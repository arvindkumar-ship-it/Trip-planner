import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { AddressInfo } from 'node:net';

process.env.NODE_ENV = 'test';
process.env.RAAHGIR_ADMIN_EMAILS = 'ops@raahgir.test';
process.env.RAAHGIR_PAYMENTS = 'demo';
process.env.RAAHGIR_LOG_MAIL = '0';
process.env.RAAHGIR_RATE_LIMIT = 'off';

const { createApp } = await import('../src/app');
const { SESSION_COOKIE } = await import('../src/router');
const { resolveSession } = await import('../src/services/accounts');
const { saveItinerary } = await import('../src/services/itineraries');
const { approveReplan, planPacingOptions, requestReplan, restoreVersion, startHistory } = await import('@raahgir/catalog');
const { trip } = await import('../../engine/test/fixtures');

const instance = createApp(':memory:', 1);
let base = '';

before(async () => {
  await new Promise<void>((resolve) => instance.server.listen(0, resolve));
  base = `http://127.0.0.1:${(instance.server.address() as AddressInfo).port}`;
});
after(() => instance.close());

class Client {
  cookie = '';
  async call<T = any>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T; headers: Headers }> {
    const response = await fetch(base + path, {
      method,
      headers: { 'x-raahgir-csrf': '1', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(this.cookie ? { cookie: this.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0]!;
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Not JSON (calendar export).
    }
    return { status: response.status, body: parsed as T, headers: response.headers };
  }
}

const draft = {
  cityId: 'jaipur',
  startDate: '2026-12-18',
  days: 5,
  dayStart: '08:30',
  dayEnd: '20:00',
  mustSee: [],
  exclude: [],
  depth: 'standard',
  members: [
    { key: 'a', name: 'Dadi', ageBand: 'senior', mobility: 'limited', pace: 'relaxed', vegetarian: true, heatTolerance: 0.2, crowdTolerance: 0.3, feelings: { spiritual: 'like' }, comparisons: [] },
    { key: 'b', name: 'Riya', ageBand: 'teen', mobility: 'full', pace: 'packed', vegetarian: true, heatTolerance: 0.7, crowdTolerance: 0.7, feelings: { photography: 'like' }, comparisons: [] },
  ],
};

async function signedUp(email: string, upgrade = false) {
  const client = new Client();
  const response = await client.call('POST', '/api/auth/signup', { name: 'Arvind Kumar', email, password: 'jaipur-trip-2026' });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  if (upgrade) {
    const order = await client.call('POST', '/api/billing/orders', { product: 'plan:yatri:month' });
    await client.call('POST', '/api/billing/demo-complete', { orderId: order.body.orderId });
  }
  const principal = resolveSession(instance.app.db, client.cookie.slice(`${SESSION_COOKIE}=`.length))!;
  assert.ok(principal);
  return { client, principal };
}

// One planning run, shared by every test below: Fast over Jaipur and Pushkar, 5 days.
const fast = planPacingOptions(trip({ days: 5, mustSee: [] }), ['jaipur', 'pushkar-ajmer'])[2]!;
const history = startHistory(fast, '2026-11-29T10:00:00.000Z');
const restored = restoreVersion(history, 1, '2026-11-29T11:00:00.000Z');
// Planning blocks the thread for seconds, so the replan proposal is made up front, before any request is in flight.
const proposal = requestReplan(history, { kind: 'too-packed' });

describe('saved itinerary', () => {
  it('saves versions append-only and gives them back without the planning request', async () => {
    const { client, principal } = await signedUp('save@example.com');
    const created = await client.call('POST', '/api/trips', { draft });
    const tripId = created.body.id as string;

    assert.equal((await client.call('GET', `/api/trips/${tripId}/itinerary`)).status, 404);

    assert.deepEqual(saveItinerary(instance.app.db, principal, tripId, history, 'test'), { version: 1, added: 1 });
    assert.deepEqual(saveItinerary(instance.app.db, principal, tripId, history, 'test'), { version: 1, added: 0 }, 'saving the same history again changes nothing');
    assert.deepEqual(saveItinerary(instance.app.db, principal, tripId, restored, 'test'), { version: 2, added: 1 });

    const saved = await client.call('GET', `/api/trips/${tripId}/itinerary`);
    assert.equal(saved.status, 200);
    assert.equal(saved.body.latestVersion, 2);
    assert.deepEqual(saved.body.versions.map((entry: any) => [entry.version, entry.source]), [[2, 'restore'], [1, 'initial']]);
    assert.deepEqual(saved.body.current.route.map((entry: any) => entry.cityId), ['jaipur', 'pushkar-ajmer']);
    assert.equal(saved.body.current.request, undefined, 'tastes and tolerances stay on the server');
    assert.match(saved.body.notice, /estimates/);

    const first = await client.call('GET', `/api/trips/${tripId}/itinerary?version=1`);
    assert.equal(first.body.current.version, 1);
    assert.equal((await client.call('GET', `/api/trips/${tripId}/itinerary?version=9`)).status, 404);
  });

  it('refuses a history that does not continue what is saved', async () => {
    const { client, principal } = await signedUp('conflict@example.com');
    const tripId = (await client.call('POST', '/api/trips', { draft })).body.id as string;
    saveItinerary(instance.app.db, principal, tripId, restored, 'test');

    const other = startHistory(fast, '2026-11-30T10:00:00.000Z');
    assert.throws(() => saveItinerary(instance.app.db, principal, tripId, other, 'test'), /changed somewhere else/);
    assert.throws(() => saveItinerary(instance.app.db, principal, tripId, history, 'test'), /changed somewhere else/, 'a shorter history would drop a version');
    assert.throws(() => saveItinerary(instance.app.db, principal, tripId, { versions: [] }, 'test'), /numbered/);
  });

  it('restores an older version as a new one, and only for the trip’s own workspace', async () => {
    const { client, principal } = await signedUp('restore@example.com');
    const { client: stranger } = await signedUp('stranger-restore@example.com');
    const tripId = (await client.call('POST', '/api/trips', { draft })).body.id as string;
    saveItinerary(instance.app.db, principal, tripId, history, 'test');

    assert.equal((await stranger.call('POST', `/api/trips/${tripId}/itinerary/restore`, { version: 1 })).status, 404);
    assert.equal((await client.call('POST', `/api/trips/${tripId}/itinerary/restore`, { version: 7 })).status, 404);
    const done = await client.call('POST', `/api/trips/${tripId}/itinerary/restore`, { version: 1 });
    assert.equal(done.status, 201);
    assert.deepEqual(done.body, { version: 2, added: 1 });
    const saved = await client.call('GET', `/api/trips/${tripId}/itinerary`);
    assert.equal(saved.body.current.note, 'Restored version 1');
    assert.equal(saved.body.versions.length, 2);
    assert.equal((await stranger.call('GET', `/api/trips/${tripId}/itinerary`)).status, 404);
  });
});

describe('share link for an itinerary', () => {
  it('uses the existing share links, shows no tastes, and stops when revoked', async () => {
    const { client, principal } = await signedUp('share@example.com');
    const tripId = (await client.call('POST', '/api/trips', { draft })).body.id as string;

    assert.equal((await client.call('POST', `/api/trips/${tripId}/share`, {})).status, 400, 'nothing to share before a plan or itinerary exists');
    saveItinerary(instance.app.db, principal, tripId, history, 'test');

    const link = await client.call('POST', `/api/trips/${tripId}/share`, {});
    assert.equal(link.status, 201);
    const open = new Client();
    const shared = await open.call('GET', `/api/share/${link.body.token}/itinerary`);
    assert.equal(shared.status, 200);
    assert.deepEqual(shared.body.route.map((entry: any) => entry.cityId), ['jaipur', 'pushkar-ajmer']);
    assert.ok(shared.body.route.every((entry: any) => entry.cityName && entry.nights >= 2));
    // First name, age band and an opaque key (a phone picks who it is on the live trip day); nothing else.
    assert.deepEqual(Object.keys(shared.body.travellers[0]).sort(), ['ageBand', 'key', 'name']);
    assert.ok(Array.isArray(shared.body.map.days) && shared.body.map.days.length > 0);
    assert.equal(shared.body.brand, null);
    assert.match(shared.body.notice, /not live or measured/);
    assert.doesNotMatch(JSON.stringify(shared.body), /heatTolerance|crowdTolerance|taste/);

    const views = (await client.call('GET', `/api/trips/${tripId}`)).body.shareLinks[0].views;
    assert.equal(views, 1);

    await client.call('DELETE', `/api/trips/${tripId}/share/${link.body.id}`);
    assert.equal((await open.call('GET', `/api/share/${link.body.token}/itinerary`)).status, 404);
  });
});

describe('calendar export of an itinerary', () => {
  it('is a paid feature, like the single-city export', async () => {
    const { client, principal } = await signedUp('free-ics@example.com');
    const tripId = (await client.call('POST', '/api/trips', { draft })).body.id as string;
    saveItinerary(instance.app.db, principal, tripId, history, 'test');
    assert.equal((await client.call('GET', `/api/trips/${tripId}/itinerary.ics`)).status, 402);
  });

  it('lists the drive, the stops and each base, and says drive times are estimated', async () => {
    const { client, principal } = await signedUp('paid-ics@example.com', true);
    const tripId = (await client.call('POST', '/api/trips', { draft })).body.id as string;
    assert.equal((await client.call('GET', `/api/trips/${tripId}/itinerary.ics`)).status, 400);
    saveItinerary(instance.app.db, principal, tripId, history, 'test');

    const response = await client.call<string>('GET', `/api/trips/${tripId}/itinerary.ics`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /text\/calendar/);
    assert.match(response.headers.get('content-disposition') ?? '', /raahgir-itinerary\.ics/);
    const text = response.body.replace(/\r\n /g, '');
    assert.ok(text.startsWith('BEGIN:VCALENDAR\r\n') && text.endsWith('END:VCALENDAR\r\n'));
    assert.equal((text.match(/BEGIN:VEVENT/g) ?? []).length, (text.match(/END:VEVENT/g) ?? []).length);
    assert.match(text, /SUMMARY:Base: Jaipur/);
    assert.match(text, /SUMMARY:Drive: Jaipur to /);
    assert.match(text, /by road\\, \d+ km/);
    assert.match(text, /Estimated from curated road times\\, not live traffic/);
    assert.match(text, /DTSTART;TZID=Asia\/Kolkata:\d{8}T\d{6}/);
    assert.match(text, /DTSTART;VALUE=DATE:20261218/);
    assert.doesNotMatch(text, /real-time|guaranteed|verified/i);
    const uids = text.match(/^UID:.*$/gm) ?? [];
    assert.equal(new Set(uids).size, uids.length, 'every event has its own id');
  });
});

describe('approval history survives saving', () => {
  it('saves a replan only after it was approved', async () => {
    const { client, principal } = await signedUp('replan@example.com');
    const tripId = (await client.call('POST', '/api/trips', { draft })).body.id as string;
    saveItinerary(instance.app.db, principal, tripId, history, 'test');

    const afterProposal = await client.call('GET', `/api/trips/${tripId}/itinerary`);
    assert.equal(afterProposal.body.versions.length, 1, 'a proposal is never saved');

    const approved = approveReplan(history, proposal, proposal.alternatives[0]!.id, '2026-11-29T12:00:00.000Z');
    saveItinerary(instance.app.db, principal, tripId, approved, 'test');
    const saved = await client.call('GET', `/api/trips/${tripId}/itinerary`);
    assert.deepEqual(saved.body.versions.map((entry: any) => [entry.version, entry.source]), [[2, 'replan'], [1, 'initial']]);
  });
});
