import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { AddressInfo } from 'node:net';

process.env.NODE_ENV = 'test';
process.env.RAAHGIR_PAYMENTS = 'demo';
process.env.RAAHGIR_LOG_MAIL = '0';
process.env.RAAHGIR_RATE_LIMIT = 'off';

const { createApp } = await import('../src/app');
const { SESSION_COOKIE } = await import('../src/router');
const { resolveSession } = await import('../src/services/accounts');
const { saveItinerary } = await import('../src/services/itineraries');
const { resetLive } = await import('../src/services/live');
const { routeCitiesOf, sanitizeDraft } = await import('../src/draft');
const { CLASSIC_CIRCUIT, planPacingOptions, startHistory } = await import('@raahgir/catalog');
const { trip } = await import('../../engine/test/fixtures');

const instance = createApp(':memory:', 1);
let base = '';

before(async () => {
  await new Promise<void>((resolve) => instance.server.listen(0, resolve));
  base = `http://127.0.0.1:${(instance.server.address() as AddressInfo).port}`;
});
after(() => {
  resetLive();
  instance.close();
});

class Client {
  cookie = '';
  async call<T = any>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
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
      // Not JSON.
    }
    return { status: response.status, body: parsed as T };
  }
}

const draft = {
  cityId: 'jaipur',
  startDate: '2026-12-18',
  days: 3,
  dayStart: '08:30',
  dayEnd: '20:00',
  mustSee: ['amber-fort'],
  exclude: [],
  depth: 'standard',
  origin: 'Delhi',
  budget: 'comfortable',
  members: [
    { key: 'dadi', name: 'Dadi', ageBand: 'senior', mobility: 'limited', pace: 'relaxed', vegetarian: true, heatTolerance: 0.2, crowdTolerance: 0.3, feelings: {}, comparisons: [] },
    { key: 'riya', name: 'Riya', ageBand: 'teen', mobility: 'full', pace: 'packed', vegetarian: true, heatTolerance: 0.7, crowdTolerance: 0.7, feelings: {}, comparisons: [], mustSee: ['pushkar-ghats'] },
  ],
};

async function signedUp(email: string) {
  const client = new Client();
  const response = await client.call('POST', '/api/auth/signup', { name: 'Arvind Kumar', email, password: 'jaipur-trip-2026' });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  const principal = resolveSession(instance.app.db, client.cookie.slice(`${SESSION_COOKIE}=`.length))!;
  return { client, principal };
}

describe('the place catalogue the app shows', () => {
  it('gives every place a position, a typical crowd and, for the landmarks, a guide, a weight and a chosen photo', async () => {
    const cities = (await new Client().call('GET', '/api/cities')).body as any[];
    const amber = cities[0].places.find((place: any) => place.id === 'amber-fort');
    assert.equal(amber.popularity, 1);
    assert.ok(amber.guide.famousFor && amber.guide.dontMiss.length > 0 && amber.guide.bestTime);
    assert.match(amber.photoFile, /Amber Fort/);
    assert.equal(amber.crowd.length, 24);
    assert.ok(Number.isFinite(amber.lat) && Number.isFinite(amber.lng));
    assert.ok(Array.isArray(amber.nearbyFood));
    const unguided = cities.flatMap((city) => city.places).find((place: any) => !place.guide);
    assert.equal(unguided.guide, null, 'places without a written guide say so instead of inventing one');
  });
});

describe('a draft across cities', () => {
  it('keeps must-sees from any city, and plans the cities they are in first', () => {
    const clean = sanitizeDraft(draft);
    assert.deepEqual(clean.members[1]!.mustSee, ['pushkar-ghats']);
    assert.equal(clean.origin, 'Delhi');
    assert.equal(clean.budget, 'comfortable');
    assert.deepEqual(routeCitiesOf(clean, CLASSIC_CIRCUIT).slice(0, 2), ['jaipur', 'pushkar-ajmer']);
    assert.throws(() => sanitizeDraft({ ...draft, mustSee: ['not-a-place'] }), /not a place Raahgir knows/);
    assert.throws(() => sanitizeDraft({ ...draft, budget: 'free' }), /budget/);
  });
});

describe('outside services when they cannot be reached', () => {
  it('falls back to Raahgir’s own estimates and labels them so', async () => {
    const client = new Client();
    const route = await client.call('POST', '/api/geo/route', { points: [{ lat: 26.9124, lng: 75.7873 }, { lat: 26.9855, lng: 75.8513 }] });
    assert.equal(route.status, 200);
    assert.equal(route.body.basis, 'straight');
    assert.ok(route.body.minutes > 0 && route.body.km > 0);

    const weather = await client.call('GET', '/api/geo/weather?lat=26.91&lng=75.79&dates=2026-12-18,2026-12-19');
    assert.equal(weather.status, 200);
    assert.ok(weather.body.days.every((day: any) => day.basis === 'typical' && /Typical for December/.test(day.summary)));

    const traffic = await client.call('GET', '/api/geo/traffic?from=26.91,75.79&to=26.98,75.85&date=2026-12-18&hour=18&minutes=30');
    assert.equal(traffic.body.basis, 'typical');
    assert.ok(traffic.body.minutes > 30, 'evening traffic is slower than a clear road');

    const hotels = await client.call('GET', '/api/hotels?cityId=jaipur&checkin=2026-12-18&checkout=2026-12-20&adults=4&budget=comfortable');
    assert.equal(hotels.body.basis, 'estimated');
    assert.equal(hotels.body.nights, 2);
    assert.equal(hotels.body.rooms, 2);
    assert.match(hotels.body.note, /not a live price/);

    const crowd = await client.call('GET', '/api/crowd/amber-fort?date=2026-12-18');
    assert.equal(crowd.body.basis, 'typical');
    assert.equal(crowd.body.hours.length, 24);

    assert.equal((await client.call('POST', '/api/geo/route', { points: [{ lat: 200, lng: 1 }, { lat: 1, lng: 1 }] })).status, 400);
  });
});

describe('live trip day', () => {
  const option = planPacingOptions(trip({ days: 3, mustSee: [] }), ['jaipur'])[1]!;

  it('shares positions only while the owner has turned it on, and only for the trip’s travellers', async () => {
    const { client, principal } = await signedUp('live@example.com');
    const tripId = (await client.call('POST', '/api/trips', { draft })).body.id as string;
    saveItinerary(instance.app.db, principal, tripId, startHistory(option, '2026-11-30T08:00:00.000Z'), 'test');
    const link = await client.call('POST', `/api/trips/${tripId}/share`, {});
    const phone = new Client();
    const token = link.body.token as string;

    const early = await phone.call('POST', `/api/share/${token}/live`, { memberKey: 'dadi', lat: 26.98, lng: 75.85, accuracy: 12 });
    assert.equal(early.status, 409, 'nobody is tracked until the owner starts the live day');

    assert.equal((await client.call('POST', `/api/trips/${tripId}/live/start`)).body.live, true);
    assert.equal((await phone.call('POST', `/api/share/${token}/live`, { memberKey: 'dadi', lat: 26.98, lng: 75.85, accuracy: 12 })).status, 200);
    assert.equal((await phone.call('POST', `/api/share/${token}/live`, { memberKey: 'someone-else', lat: 26.98, lng: 75.85 })).status, 400);

    const seen = await client.call('GET', `/api/trips/${tripId}/live`);
    assert.deepEqual(seen.body.positions.map((position: any) => [position.name, position.lat]), [['Dadi', 26.98]]);

    const { client: stranger } = await signedUp('stranger-live@example.com');
    assert.equal((await stranger.call('GET', `/api/trips/${tripId}/live`)).status, 404);

    // The stream opens with the current positions.
    const response = await fetch(`${base}/api/share/${token}/live/stream`);
    assert.match(response.headers.get('content-type') ?? '', /text\/event-stream/);
    const reader = response.body!.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    assert.match(first, /event: positions/);
    assert.match(first, /Dadi/);
    await reader.cancel();

    assert.equal((await client.call('POST', `/api/trips/${tripId}/live/stop`)).body.live, false);
    assert.deepEqual((await phone.call('GET', `/api/share/${token}/live`)).body.positions, [], 'positions are forgotten when sharing stops');
  });
});

describe('the budget the family chose', () => {
  it('moves the estimate, and every option says its hours and rests', async () => {
    const client = new Client();
    const short = { ...draft, days: 2, mustSee: [], members: draft.members.map((member) => ({ ...member, mustSee: [] })) };
    const simple = await client.call('POST', '/api/try/options', { draft: { ...short, budget: 'simple' } });
    const luxury = await client.call('POST', '/api/try/options', { draft: { ...short, budget: 'luxury' } });
    assert.equal(simple.status, 200, JSON.stringify(simple.body));
    assert.ok(luxury.body.options[0].budget.highInr > simple.body.options[0].budget.highInr);
    assert.equal(luxury.body.options[0].budget.level, 'luxury');
    for (const option of simple.body.options) assert.match(option.hours.start, /^\d\d:\d\d$/);
  });
});

describe('the health check', () => {
  it('answers GET and HEAD at once, at /health and /api/health, and is never cached', async () => {
    for (const path of ['/health', '/api/health', '/healthz']) {
      const get = await fetch(base + path);
      assert.equal(get.status, 200);
      assert.equal(get.headers.get('cache-control'), 'no-store');
      assert.deepEqual(await get.json(), { status: 'ok', ok: true });
      const head = await fetch(base + path, { method: 'HEAD' });
      assert.equal(head.status, 200, `HEAD ${path}`);
    }
  });
});

describe('planning in the background', () => {
  it('starts a preview, answers at once with a job, gives the same job to a reload, and finishes', async () => {
    const client = new Client();
    const short = { ...draft, days: 2, mustSee: [], members: draft.members.map((member) => ({ ...member, mustSee: [] })) };
    const started = await client.call('POST', '/api/try/options', { draft: short, async: true });
    assert.equal(started.status, 202);
    assert.ok(['running', 'done'].includes(started.body.status));
    const again = await client.call('POST', '/api/try/options', { draft: short, async: true });
    assert.equal(again.body.jobId, started.body.jobId, 'a reload does not start a second plan');
    let job = started.body;
    for (let attempt = 0; attempt < 120 && job.status === 'running'; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      job = (await client.call('GET', `/api/try/options/${job.jobId}`)).body;
    }
    assert.equal(job.status, 'done', JSON.stringify(job));
    assert.equal(job.result.options.length, 3);
    assert.equal((await client.call('GET', '/api/try/options/job_nope')).status, 404);
  });
});
