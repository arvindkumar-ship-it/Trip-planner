import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { planTrip } from '../src/planner';
import { city, trip } from './fixtures';

describe('planTrip', () => {
  const request = trip();
  const plan = planTrip(city, request, 'standard');
  const visits = plan.days.flatMap((day) => day.items.filter((item) => item.kind === 'visit'));

  it('includes every must-see place', () => {
    assert.deepEqual(plan.mustSeeMissing, []);
    assert.ok(visits.some((visit) => visit.placeId === 'amber-fort'));
  });

  it('never repeats a place, as a main stop or as a side trip', () => {
    const ids = visits.flatMap((visit) => [visit.placeId, ...(visit.split?.placeId ? [visit.split.placeId] : [])]);
    assert.equal(new Set(ids).size, ids.length);
  });

  it('keeps each day inside its hours and orders stops in time', () => {
    for (const day of plan.days) {
      const starts = day.items.map((item) => item.start);
      assert.deepEqual([...starts].sort(), starts);
      assert.ok(day.returnAt <= '21:30', `${day.date} returns at ${day.returnAt}`);
    }
  });

  it('explains every visit and reports how it survives traffic', () => {
    for (const visit of visits) assert.ok(visit.reasons.length > 0 || visit.split, `${visit.name} has no reason`);
    for (const day of plan.days) {
      assert.equal(day.robustness.samples, 1000);
      assert.ok(day.robustness.allStopsProbability >= 0 && day.robustness.allStopsProbability <= 1);
    }
  });

  it('gives a fit score to every member', () => {
    assert.deepEqual(plan.members.map((m) => m.memberId), request.members.map((m) => m.id));
    for (const summary of plan.members) assert.ok(summary.fit >= 0 && summary.fit <= 100);
  });

  it('is reproducible for the same request', () => {
    assert.deepEqual(planTrip(city, request, 'standard').days, plan.days);
  });
});
