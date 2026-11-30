import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { commitEdit, currentVersion, itineraryMap, planPacingOptions, previewReorder, ReplanError, startHistory, type EditProposal, type ItineraryHistory } from '../../catalog/src/index';
import { trip } from './fixtures';

const fast = planPacingOptions(trip({ days: 5, mustSee: [] }), ['jaipur', 'pushkar-ajmer'])[2]!;
const history: ItineraryHistory = startHistory(fast, '2026-11-29T10:00:00Z');
const snapshot = JSON.stringify(history);
const map = itineraryMap(currentVersion(history));

/** The first adjacent swap on any day that the planner accepts. */
function firstEdit(): { date: string; order: string[]; proposal: EditProposal } {
  for (const day of map.days.filter((entry) => entry.editable)) {
    for (let i = 0; i < day.stops.length - 1; i++) {
      const order = day.stops.map((stop) => stop.id);
      [order[i], order[i + 1]] = [order[i + 1]!, order[i]!];
      try {
        return { date: day.date, order, proposal: previewReorder(history, day.date, order) };
      } catch (error) {
        if (!(error instanceof ReplanError)) throw error;
      }
    }
  }
  throw new Error('no editable day');
}

describe('itinerary map', () => {
  it('has pickup and drop pins, a stay pin for every city and an activity pin for every stop', () => {
    const roles = map.pins.flatMap((pin) => pin.roles);
    assert.ok(roles.includes('pickup') && roles.includes('drop'));
    assert.equal(roles.filter((role) => role === 'stay').length, 2);
    const stopIds = new Set(map.days.flatMap((day) => day.stops.filter((stop) => !stop.rest).map((stop) => stop.id)));
    assert.ok(stopIds.size > 0);
    for (const id of stopIds) assert.ok(map.pins.some((pin) => pin.id === id && pin.roles.includes('activity')), `pin for ${id}`);
  });

  it('draws one route per day with minutes on every leg, the drive between cities included', () => {
    assert.equal(map.days.length, 5);
    assert.deepEqual(map.days.map((day) => day.dayNumber), [1, 2, 3, 4, 5]);
    assert.equal(map.days.flatMap((day) => day.segments).filter((segment) => segment.kind === 'drive').length, 1);
    for (const day of map.days) for (const segment of day.segments) assert.ok(Number.isFinite(segment.minutes) && segment.minutes >= 0);
    assert.equal(map.basis, 'estimated');
  });
});

describe('reordering a day', () => {
  const { date, order, proposal } = firstEdit();

  it('previews the new day and its impact, and changes nothing', () => {
    assert.deepEqual(proposal.day.items.map((item) => (item.kind === 'rest' ? '~rest' : item.placeId)), order);
    assert.equal(proposal.baseVersion, 1);
    assert.ok(proposal.impact.lines.some((line) => /travel time/i.test(line)) && proposal.impact.lines.some((line) => /Tiredness/.test(line)));
    assert.equal(proposal.impact.removedStops.length + proposal.impact.addedStops.length, 0, 'a reorder never adds or drops a stop');
    assert.equal(JSON.stringify(history), snapshot);
  });

  it('becomes a new version only when committed, and only on the version it was made against', () => {
    const next = commitEdit(history, proposal, '2026-11-29T11:00:00Z');
    assert.deepEqual(next.versions.map((entry) => [entry.version, entry.source]), [[1, 'initial'], [2, 'edit']]);
    assert.deepEqual(next.versions[0], history.versions[0]);
    assert.equal(next.versions[1]!.note, `Reordered stops on ${date}`);
    assert.equal(itineraryMap(currentVersion(next)).days.find((day) => day.date === date)!.stops.map((stop) => stop.id).join(), order.join());
    assert.throws(() => commitEdit(next, proposal, 't'), ReplanError, 'stale preview');
    assert.equal(JSON.stringify(history), snapshot);
  });

  it('refuses stops that are not the day’s own and days that are not in the trip', () => {
    assert.throws(() => previewReorder(history, date, [...order.slice(1), 'nope']), ReplanError);
    assert.throws(() => previewReorder(history, '2030-01-01', order), ReplanError);
  });
});
