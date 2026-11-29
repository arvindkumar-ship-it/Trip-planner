import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { checkRoute, evenRoute, maxBases, planMultiCity, RouteError, tripDays } from '../../catalog/src/index';
import { trip } from './fixtures';

const codes = (route: Parameters<typeof checkRoute>[0]) => checkRoute(route).map((issue) => `${issue.severity}:${issue.code}`);

describe('route rules', () => {
  it('limits the number of bases by trip length', () => {
    assert.deepEqual([3, 4, 5, 7, 8, 12, 13, 16, 17, 20].map(maxBases), [1, 1, 3, 3, 4, 4, 5, 5, 6, 6]);
  });

  it('counts a trip as one day more than its nights', () => {
    assert.equal(tripDays([{ cityId: 'jaipur', nights: 2 }, { cityId: 'udaipur', nights: 3 }]), 6);
  });

  it('splits nights evenly, spare nights to the earliest cities', () => {
    assert.deepEqual(evenRoute(['jaipur', 'jodhpur', 'udaipur'], 9).map((base) => base.nights), [3, 3, 2]);
    assert.deepEqual(evenRoute(['jaipur', 'jodhpur'], 6).map((base) => base.nights), [3, 2]);
  });

  it('accepts a realistic route with no issues', () => {
    assert.deepEqual(codes([{ cityId: 'jaipur', nights: 2 }, { cityId: 'pushkar-ajmer', nights: 2 }, { cityId: 'udaipur', nights: 2 }]), []);
  });

  it('blocks too many bases and bases with fewer than two nights', () => {
    const crowded = [
      { cityId: 'jaipur', nights: 1 },
      { cityId: 'pushkar-ajmer', nights: 1 },
      { cityId: 'udaipur', nights: 1 },
      { cityId: 'jodhpur', nights: 1 },
    ];
    const found = codes(crowded);
    assert.ok(found.includes('block:too-many-bases'));
    assert.equal(found.filter((code) => code === 'block:too-few-nights').length, 4);
  });

  it('lets a single city have just one night', () => {
    assert.deepEqual(codes([{ cityId: 'jaipur', nights: 1 }]), []);
  });

  it('warns about a long drive and names the city it passes through', () => {
    const [issue] = checkRoute([{ cityId: 'jaipur', nights: 2 }, { cityId: 'jaisalmer', nights: 2 }]);
    assert.equal(issue?.severity, 'warn');
    assert.equal(issue?.code, 'long-transfer');
    assert.match(issue!.message, /Jodhpur/);
    assert.match(issue!.message, /estimated/);
  });

  it('blocks unknown cities and empty routes, and warns about repeats', () => {
    assert.deepEqual(codes([{ cityId: 'goa', nights: 2 }]), ['block:unknown-city']);
    assert.deepEqual(codes([]), ['block:empty-route']);
    assert.ok(codes([{ cityId: 'jaipur', nights: 2 }, { cityId: 'pushkar-ajmer', nights: 2 }, { cityId: 'jaipur', nights: 2 }]).includes('warn:repeat-base'));
  });
});

describe('multi-city planning', () => {
  const route = [
    { cityId: 'jaipur', nights: 2 },
    { cityId: 'pushkar-ajmer', nights: 2 },
    { cityId: 'udaipur', nights: 2 },
  ];
  const result = planMultiCity(route, trip({ startDate: '2026-12-18', mustSee: [] }), 'standard');

  it('covers every day once, in order', () => {
    assert.equal(result.days, 7);
    assert.deepEqual(result.legs.map((leg) => [leg.cityId, leg.startDate, leg.endDate]), [
      ['jaipur', '2026-12-18', '2026-12-19'],
      ['pushkar-ajmer', '2026-12-20', '2026-12-21'],
      ['udaipur', '2026-12-22', '2026-12-24'],
    ]);
    const planned = result.legs.reduce((sum, leg) => sum + (leg.transfer?.plan?.days.length ?? 0) + (leg.plan?.days.length ?? 0), 0);
    const travelOnly = result.legs.filter((leg) => leg.transfer && leg.transfer.plan === null).length;
    assert.equal(planned + travelOnly, 7);
  });

  it('adds the estimated drive between bases', () => {
    assert.equal(result.legs[0]!.transfer, undefined);
    assert.equal(result.legs[1]!.transfer?.drive.minutes, 150);
    assert.equal(result.legs[2]!.transfer?.drive.basis, 'estimated');
    assert.equal(result.roadMinutes, 150 + 270);
  });

  it('sightsees on a short arrival day and leaves a long one for travel', () => {
    assert.ok(result.legs[1]!.transfer?.plan, 'a 2 h 30 min drive still leaves time to see something');
    assert.equal(result.legs[2]!.transfer?.plan, null, 'a 4 h 30 min drive is a travel day');
  });

  it('does not repeat a place within a city', () => {
    for (const leg of result.legs) {
      const ids = [...(leg.transfer?.plan?.days ?? []), ...(leg.plan?.days ?? [])].flatMap((day) => day.items.flatMap((item) => (item.kind === 'visit' ? [item.placeId] : [])));
      assert.equal(new Set(ids).size, ids.length, `${leg.cityId} repeats a place`);
    }
  });

  it('refuses a route that breaks a blocking rule', () => {
    assert.throws(() => planMultiCity([{ cityId: 'jaipur', nights: 1 }, { cityId: 'udaipur', nights: 1 }], trip(), 'standard'), RouteError);
  });
});
