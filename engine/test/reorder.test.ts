import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { planTrip, reorderDay, ReorderError, REST_STOP, type Plan } from '../src/index';
import { city, trip } from './fixtures';

const request = trip({ days: 2, mustSee: [] });
const plan = planTrip(city, request, 'standard');
const snapshot = JSON.stringify(plan);
const orderOf = (day: Plan['days'][number]) => day.items.map((item) => (item.kind === 'rest' ? REST_STOP : item.placeId));

/** The first day and order, other than the current one, that the planner accepts. */
function reorderable() {
  for (let dayIndex = 0; dayIndex < plan.days.length; dayIndex++) {
    const current = orderOf(plan.days[dayIndex]!);
    for (let i = 0; i < current.length; i++) {
      for (let j = i + 1; j < current.length; j++) {
        const order = [...current];
        [order[i], order[j]] = [order[j]!, order[i]!];
        try {
          return { dayIndex, order, edited: reorderDay(city, request, plan, dayIndex, order) };
        } catch (error) {
          if (!(error instanceof ReorderError)) throw error;
        }
      }
    }
  }
  throw new Error('no reorderable day in the fixture plan');
}

describe('reorderDay', () => {
  const { dayIndex, order, edited } = reorderable();

  it('puts the stops in the order given and keeps every stop', () => {
    assert.deepEqual(orderOf(edited.days[dayIndex]!), order);
    assert.deepEqual([...orderOf(edited.days[dayIndex]!)].sort(), [...orderOf(plan.days[dayIndex]!)].sort());
  });

  it('works out times and travel again, and leaves other days and the original alone', () => {
    const times = edited.days[dayIndex]!.items.map((item) => [item.start, item.end]);
    for (let i = 1; i < times.length; i++) assert.ok(times[i]![0]! >= times[i - 1]![1]!, 'stops follow each other in time');
    edited.days.forEach((day, index) => {
      if (index !== dayIndex) assert.deepEqual(day, plan.days[index]);
    });
    assert.equal(JSON.stringify(plan), snapshot);
    assert.equal(edited.assessment?.days.length, plan.days.length);
    assert.equal(edited.members.length, plan.members.length);
  });

  it('refuses anything but a reorder of the stops the day has', () => {
    const current = orderOf(plan.days[dayIndex]!);
    assert.throws(() => reorderDay(city, request, plan, dayIndex, current.slice(1)), ReorderError);
    assert.throws(() => reorderDay(city, request, plan, dayIndex, [...current.slice(1), 'not-a-place']), ReorderError);
    assert.throws(() => reorderDay(city, request, plan, 9, current), ReorderError);
  });
});
