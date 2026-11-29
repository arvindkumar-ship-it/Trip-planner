import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { AddressInfo } from 'node:net';

process.env.NODE_ENV = 'test';
process.env.RAAHGIR_ADMIN_EMAILS = 'ops@raahgir.test';
process.env.RAAHGIR_PAYMENTS = 'demo';
process.env.RAAHGIR_LOG_MAIL = '0';
process.env.RAAHGIR_RATE_LIMIT = 'off';

const { createApp } = await import('../src/app');

const instance = createApp(':memory:', 1);
let base = '';

before(async () => {
  await new Promise<void>((resolve) => instance.server.listen(0, resolve));
  base = `http://127.0.0.1:${(instance.server.address() as AddressInfo).port}`;
});
after(() => instance.close());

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
    return { status: response.status, body: (await response.json().catch(() => ({}))) as T };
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
  const tripId = (await client.call('POST', '/api/trips', { draft })).body.id as string;
  return { client, tripId };
}

describe('choosing and changing an itinerary in the app', () => {
  it('keeps multi-city planning inside the plan’s limits', async () => {
    const { client, tripId } = await signedUp('free-options@example.com');
    const response = await client.call('POST', `/api/trips/${tripId}/itinerary/options`, {});
    assert.equal(response.status, 402);
    assert.equal(response.body.code, 'upgrade_required');
  });

  it('runs the whole flow: options, choose, map, reorder, replan, approve, reject', async () => {
    const { client, tripId } = await signedUp('flow@example.com', true);
    const { client: stranger, tripId: strangerTrip } = await signedUp('stranger-flow@example.com', true);
    const path = (rest = '') => `/api/trips/${tripId}/itinerary${rest}`;

    assert.equal((await client.call('POST', path('/options'), { cityIds: ['atlantis'] })).status, 400);

    // Three options, with no plan or tastes in them.
    const options = await client.call('POST', path('/options'), {});
    assert.equal(options.status, 200, JSON.stringify(options.body));
    assert.deepEqual(options.body.options.map((option: any) => option.pace), ['relaxed', 'balanced', 'fast']);
    assert.ok(options.body.options.every((option: any) => option.tradeOffs.length > 0 && option.plan === undefined && option.request === undefined));
    assert.ok(options.body.options[0].bases <= options.body.options[2].bases);

    // The choice must be this trip's own, and a real pace.
    assert.equal((await stranger.call('POST', `/api/trips/${strangerTrip}/itinerary`, { optionsId: options.body.optionsId, pace: 'fast' })).status, 404);
    assert.equal((await client.call('POST', path(), { optionsId: 'opt_missing', pace: 'fast' })).status, 404);
    assert.equal((await client.call('POST', path(), { optionsId: options.body.optionsId, pace: 'slow' })).status, 400);
    assert.equal((await client.call('GET', path())).status, 404, 'nothing is saved until a choice is made');

    const started = await client.call('POST', path(), { optionsId: options.body.optionsId, pace: 'fast' });
    assert.equal(started.status, 201);
    assert.deepEqual(started.body, { version: 1, added: 1 });
    assert.equal((await client.call('POST', path(), { optionsId: options.body.optionsId, pace: 'fast' })).status, 409, 'one itinerary per trip');
    assert.equal((await client.call('POST', path('/options'), {})).status, 409);

    // The map comes with the itinerary.
    const first = await client.call('GET', path());
    const map = first.body.map;
    assert.equal(map.basis, 'estimated');
    assert.ok(map.pins.some((pin: any) => pin.roles.includes('pickup')) && map.pins.some((pin: any) => pin.roles.includes('drop')));
    assert.equal(map.days.length, 5);

    // Reorder: a preview changes nothing; a commit needs the version it was made on.
    let edit: { date: string; order: string[]; preview: any } | undefined;
    for (const day of map.days.filter((entry: any) => entry.editable)) {
      for (let i = 0; i < day.stops.length - 1 && !edit; i++) {
        const order = day.stops.map((stop: any) => stop.id);
        [order[i], order[i + 1]] = [order[i + 1], order[i]];
        const preview = await client.call('POST', path('/reorder'), { date: day.date, order });
        if (preview.status === 200) edit = { date: day.date, order, preview: preview.body };
      }
    }
    assert.ok(edit, 'a day that can be reordered');
    assert.equal(edit.preview.baseVersion, 1);
    assert.ok(edit.preview.impact.lines.length > 0 && edit.preview.map.days.length === 5);
    assert.equal((await client.call('GET', path())).body.latestVersion, 1, 'a preview saves nothing');
    assert.equal((await client.call('POST', path('/reorder'), { date: edit.date, order: [...edit.order.slice(1), 'nope'] })).status, 400);
    assert.equal((await client.call('POST', path('/reorder'), { date: edit.date, order: edit.order, commit: true, baseVersion: 7 })).status, 409);
    assert.equal((await stranger.call('POST', `/api/trips/${strangerTrip}/itinerary/reorder`, { date: edit.date, order: edit.order })).status, 404);
    const committed = await client.call('POST', path('/reorder'), { date: edit.date, order: edit.order, commit: true, baseVersion: 1 });
    assert.equal(committed.status, 200);
    assert.deepEqual(committed.body, { version: 2, added: 1 });
    const edited = (await client.call('GET', path())).body;
    assert.deepEqual(edited.versions.map((entry: any) => [entry.version, entry.source]), [[2, 'edit'], [1, 'initial']]);
    assert.equal(edited.map.days.find((day: any) => day.date === edit!.date).stops.map((stop: any) => stop.id).join(), edit.order.join());

    // Replan: only when asked, nothing changes until one alternative is approved.
    assert.equal((await client.call('POST', path('/replan'), { change: { kind: 'skip-city' } })).status, 400);
    const proposal = await client.call('POST', path('/replan'), { change: { kind: 'too-packed' } });
    assert.equal(proposal.status, 200, JSON.stringify(proposal.body));
    assert.ok(proposal.body.alternatives.length >= 2 && proposal.body.alternatives.length <= 3);
    assert.ok(proposal.body.alternatives.every((alt: any) => alt.impact.lines.length > 0 && alt.version === undefined));
    assert.equal((await client.call('GET', path())).body.latestVersion, 2, 'a proposal saves nothing');
    assert.equal((await stranger.call('POST', `/api/trips/${strangerTrip}/itinerary/replan/${proposal.body.proposalId}/approve`, { alternativeId: proposal.body.alternatives[0].id })).status, 404);
    assert.equal((await client.call('POST', path(`/replan/${proposal.body.proposalId}/approve`), { alternativeId: 'zz' })).status, 409);

    const approved = await client.call('POST', path(`/replan/${proposal.body.proposalId}/approve`), { alternativeId: proposal.body.alternatives[0].id });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    assert.deepEqual(approved.body, { version: 3, added: 1 });
    assert.equal((await client.call('POST', path(`/replan/${proposal.body.proposalId}/approve`), { alternativeId: proposal.body.alternatives[0].id })).status, 404, 'a proposal is used once');

    // A proposal goes stale when the itinerary moves on, and can be turned down.
    const second = await client.call('POST', path('/replan'), { change: { kind: 'too-packed' } });
    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.equal((await client.call('POST', path('/restore'), { version: 1 })).status, 201);
    assert.equal((await client.call('POST', path(`/replan/${second.body.proposalId}/approve`), { alternativeId: second.body.alternatives[0].id })).status, 409);
    assert.equal((await client.call('POST', path(`/replan/${second.body.proposalId}/reject`), {})).status, 200);
    assert.equal((await client.call('POST', path(`/replan/${second.body.proposalId}/reject`), {})).status, 404);

    const final = (await client.call('GET', path())).body;
    assert.deepEqual(final.versions.map((entry: any) => entry.source), ['restore', 'replan', 'edit', 'initial']);
    const usage = (await client.call('GET', '/api/me')).body;
    assert.ok(usage, 'the account still loads after all that');
  });
});
