import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { approveReplan, currentVersion, planPacingOptions, rejectReplan, ReplanError, requestReplan, restoreVersion, startHistory } from '../../catalog/src/index';
import { trip } from './fixtures';

describe('replan', () => {
  const fast = planPacingOptions(trip({ days: 5, mustSee: [] }), ['jaipur', 'pushkar-ajmer'])[2]!;
  const history = startHistory(fast, '2026-11-29T10:00:00Z');
  const snapshot = JSON.stringify(history);

  it('starts with one version from the chosen option and nothing else', () => {
    assert.equal(history.versions.length, 1);
    assert.deepEqual([currentVersion(history).version, currentVersion(history).source, currentVersion(history).note], [1, 'initial', 'Fast plan']);
    assert.deepEqual(currentVersion(history).route.map((base) => base.cityId), ['jaipur', 'pushkar-ajmer']);
  });

  const packed = requestReplan(history, { kind: 'too-packed' });

  it('offers two or three alternatives with their impact, and changes nothing', () => {
    assert.ok(packed.alternatives.length >= 2 && packed.alternatives.length <= 3);
    assert.equal(packed.status, 'pending');
    assert.equal(packed.baseVersion, 1);
    for (const alternative of packed.alternatives) {
      const { lines } = alternative.impact;
      assert.ok(lines.some((line) => /travel time/.test(line)));
      assert.ok(lines.some((line) => /Tiredness/.test(line)));
      assert.ok(lines.some((line) => /Cost|₹/.test(line)));
      assert.ok(lines.some((line) => /stop/.test(line)));
    }
    assert.equal(JSON.stringify(history), snapshot, 'the history is untouched until an alternative is approved');
  });

  it('never claims live or verified data in what it shows', () => {
    const text = JSON.stringify(packed.alternatives.map((alternative) => [alternative.title, alternative.why, alternative.impact.lines]));
    assert.doesNotMatch(text, /live|real-time|guaranteed|verified/i);
  });

  it('adds a new version only when an alternative is approved, keeping the old ones', () => {
    const chosen = packed.alternatives[0]!;
    const next = approveReplan(history, packed, chosen.id, '2026-11-29T11:00:00Z');
    assert.equal(next.versions.length, 2);
    assert.deepEqual(next.versions[0], history.versions[0]);
    assert.deepEqual([next.versions[1]!.version, next.versions[1]!.source, next.versions[1]!.note, next.versions[1]!.createdAt], [2, 'replan', chosen.title, '2026-11-29T11:00:00Z']);
    assert.equal(JSON.stringify(history), snapshot);
    assert.throws(() => approveReplan(next, packed, chosen.id, '2026-11-29T12:00:00Z'), ReplanError, 'a proposal made against version 1 is stale once version 2 exists');
  });

  it('refuses unknown alternatives and answered proposals', () => {
    assert.throws(() => approveReplan(history, packed, 'z', 'now'), ReplanError);
    assert.throws(() => approveReplan(history, rejectReplan(packed), 'a', 'now'), ReplanError);
    assert.equal(rejectReplan(packed).status, 'rejected');
  });

  it('restores an older version as a new one', () => {
    const next = approveReplan(history, packed, 'a', 't2');
    const back = restoreVersion(next, 1, 't3');
    assert.deepEqual([back.versions.length, currentVersion(back).version, currentVersion(back).source, currentVersion(back).note], [3, 3, 'restore', 'Restored version 1']);
    assert.deepEqual(currentVersion(back).route, history.versions[0]!.route);
    assert.throws(() => restoreVersion(history, 9, 't'), ReplanError);
  });

  it('only plans a later start for a day the family drives to another city', () => {
    assert.throws(() => requestReplan(history, { kind: 'late-start', date: '2026-12-18', delayMinutes: 120 }), ReplanError);
    assert.throws(() => requestReplan(history, { kind: 'late-start', date: '2026-12-20', delayMinutes: 10 }), ReplanError);
  });

  it('plans a later departure and a city skip as alternatives', () => {
    const late = requestReplan(history, { kind: 'late-start', date: '2026-12-20', delayMinutes: 120 });
    const leave = late.alternatives.find((alternative) => alternative.title === 'Leave later')!;
    assert.equal(leave.version.plan.legs[1]!.transfer?.leaveAt, '10:30');
    assert.equal(leave.version.leaveAt['2026-12-20'], 8 * 60 + 30 + 120);

    const skip = requestReplan(history, { kind: 'skip-city', cityId: 'pushkar-ajmer' });
    assert.ok(skip.alternatives.length >= 2);
    for (const alternative of skip.alternatives) {
      assert.deepEqual(alternative.version.route.map((base) => base.cityId), ['jaipur']);
      assert.deepEqual(alternative.impact.removedCities, ['Pushkar and Ajmer']);
      assert.equal(alternative.version.plan.days, 5);
    }
  });

  it('explains a skip that cannot be done', () => {
    assert.throws(() => requestReplan(history, { kind: 'skip-city', cityId: 'udaipur' }), /not in this trip/);
  });
});
