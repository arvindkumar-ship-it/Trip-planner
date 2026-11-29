import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FATIGUE_THRESHOLDS, TRAVEL_LIMIT_MINUTES, assessDay, fatigueLevel, sightLimit } from '../src/assess';
import type { PlanDay, PlanRest, PlanVisit } from '../src/plan';
import { planTrip } from '../src/planner';
import { city, family, member, places, trip } from './fixtures';

const adults = [member({ id: 'papa', ageBand: 'adult' }), member({ id: 'mummy', ageBand: 'adult' })];

function visit(placeId: string, start: string, end: string): PlanVisit {
  const place = places.get(placeId)!;
  return {
    kind: 'visit',
    placeId,
    name: place.name,
    area: place.area,
    category: place.category,
    start,
    end,
    travelMinutes: 0,
    temperatureC: 24,
    crowdPercent: 30,
    ticketInr: 0,
    reasons: [],
    scores: {},
  };
}

function day(overrides: Partial<PlanDay> & { sights?: number } = {}): PlanDay {
  const sightIds = city.places.filter((place) => place.category !== 'food').map((place) => place.id);
  const items = Array.from({ length: overrides.sights ?? 3 }, (_, index) => visit(sightIds[index]!, `${9 + index}:00`.padStart(5, '0'), `${10 + index}:00`.padStart(5, '0')));
  return {
    date: '2026-12-18',
    weekday: 'Friday',
    items,
    leaveAt: '08:30',
    returnAt: '17:00',
    travelMinutes: 120,
    ticketsInrPerPerson: 0,
    robustness: { samples: 1, allStopsProbability: 1, stopProbabilities: {}, returnP50: '17:00', returnP90: '17:30' } as unknown as PlanDay['robustness'],
    ...overrides,
  };
}

describe('fatigueLevel', () => {
  it('is low below 6 points, medium up to 9, high above', () => {
    assert.equal(fatigueLevel(FATIGUE_THRESHOLDS.medium - 0.1), 'low');
    assert.equal(fatigueLevel(FATIGUE_THRESHOLDS.medium), 'medium');
    assert.equal(fatigueLevel(FATIGUE_THRESHOLDS.high), 'medium');
    assert.equal(fatigueLevel(FATIGUE_THRESHOLDS.high + 0.1), 'high');
  });
});

describe('assessDay', () => {
  it('scores more time on the road as more tiring', () => {
    const short = assessDay(day({ travelMinutes: 60 }), places, adults);
    const long = assessDay(day({ travelMinutes: 240 }), places, adults);
    assert.ok(long.score > short.score);
  });

  it('scores early starts and late returns as more tiring', () => {
    const base = assessDay(day(), places, adults).score;
    assert.ok(assessDay(day({ leaveAt: '05:30' }), places, adults).score > base);
    assert.ok(assessDay(day({ returnAt: '21:30' }), places, adults).score > base);
  });

  it('scores the same day as heavier for a group with a child and a senior', () => {
    const forAdults = assessDay(day(), places, adults).score;
    const forFamily = assessDay(day(), places, family).score;
    assert.ok(forFamily > forAdults);
  });

  it('lets a rest block lower the score, never below zero', () => {
    const rest: PlanRest = { kind: 'rest', start: '13:00', end: '15:00', travelMinutes: 0, reasons: [] };
    const without = assessDay(day(), places, adults).score;
    const withRest = assessDay(day({ items: [...day().items, rest] }), places, adults).score;
    assert.ok(withRest < without);
    assert.equal(assessDay(day({ items: [rest], travelMinutes: 0, sights: 0 }), places, adults).score, 0);
  });

  it('adds heat points only for outdoor stops above the comfort temperature', () => {
    const cool = day();
    const hot = day({ items: cool.items.map((item) => (item.kind === 'visit' ? { ...item, temperatureC: 41 } : item)) });
    assert.ok(assessDay(hot, places, adults).score > assessDay(cool, places, adults).score);
  });

  it('flags a day with more than the travel limit on the road, and only then', () => {
    assert.deepEqual(assessDay(day({ travelMinutes: TRAVEL_LIMIT_MINUTES }), places, adults).flags, []);
    const flags = assessDay(day({ travelMinutes: TRAVEL_LIMIT_MINUTES + 1 }), places, adults).flags;
    assert.deepEqual(flags, [{ kind: 'travel', minutes: TRAVEL_LIMIT_MINUTES + 1, limit: TRAVEL_LIMIT_MINUTES }]);
  });

  it('flags too many sights for the most relaxed person in the group, not meals', () => {
    const limit = sightLimit(family);
    assert.ok(limit < sightLimit([member({ id: 'fast', ageBand: 'adult', pace: 'packed' })]));
    assert.deepEqual(assessDay(day({ sights: limit }), places, family).flags, []);
    assert.deepEqual(assessDay(day({ sights: limit + 1 }), places, family).flags, [{ kind: 'activities', stops: limit + 1, limit }]);
  });
});

describe('plan assessment', () => {
  const plan = planTrip(city, trip({ days: 3 }), 'standard');

  it('has one entry per day, with flags that match the numbers behind them', () => {
    assert.ok(plan.assessment);
    assert.equal(plan.assessment.days.length, plan.days.length);
    plan.days.forEach((planDay, index) => {
      const entry = plan.assessment!.days[index]!;
      const sights = planDay.items.filter((item) => item.kind === 'visit' && item.category !== 'food').length;
      assert.equal(entry.flags.some((flag) => flag.kind === 'travel'), planDay.travelMinutes > TRAVEL_LIMIT_MINUTES);
      assert.equal(entry.flags.some((flag) => flag.kind === 'activities'), sights > sightLimit(family));
      assert.equal(entry.fatigue, fatigueLevel(entry.score));
    });
  });

  it('does not change the itinerary: the same request gives the same days', () => {
    assert.deepEqual(planTrip(city, trip({ days: 3 }), 'standard').days, plan.days);
  });
});
