import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { planTrip } from '../src/planner';
import { city, member, trip } from './fixtures';

describe('landmarks', () => {
  it('keeps the places people come for in the plan of a family that has not said what it likes', () => {
    const undecided = [member({ id: 'papa', ageBand: 'adult' }), member({ id: 'mummy', ageBand: 'adult' })];
    const plan = planTrip(city, trip({ members: undecided, mustSee: [], days: 2 }), 'standard');
    const visited = new Set(plan.days.flatMap((day) => day.items.flatMap((item) => (item.kind === 'visit' ? [item.placeId] : []))));
    for (const id of ['amber-fort', 'hawa-mahal', 'city-palace']) assert.ok(visited.has(id), `${id} is in the plan`);
  });

  it('gives the landmarks their weight wherever the city is loaded from', () => {
    assert.equal(city.places.find((place) => place.id === 'amber-fort')?.popularity, 1);
    assert.equal(city.places.find((place) => place.id === 'anokhi-museum')?.popularity, 0.35);
  });
});
