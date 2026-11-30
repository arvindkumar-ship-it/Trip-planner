import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { planPacingOptions } from '../../catalog/src/index';
import { trip } from './fixtures';

describe('pacing options', () => {
  const options = planPacingOptions(trip({ days: 7, mustSee: [] }));
  const [relaxed, balanced, fast] = options as [(typeof options)[number], (typeof options)[number], (typeof options)[number]];

  it('offers exactly Relaxed, Balanced and Fast, in that order', () => {
    assert.deepEqual(options.map((option) => [option.pace, option.label]), [['relaxed', 'Relaxed'], ['balanced', 'Balanced'], ['fast', 'Fast']]);
  });

  it('differs in cities and nights per city, and keeps every route within the rules', () => {
    assert.deepEqual(options.map((option) => option.bases), [1, 2, 3]);
    assert.ok(relaxed.nightsPerBase.max > balanced.nightsPerBase.max && balanced.nightsPerBase.max > fast.nightsPerBase.max);
    for (const option of options) {
      assert.deepEqual(option.issues.filter((issue) => issue.severity === 'block'), []);
      assert.equal(option.plan.days, 7);
    }
  });

  it('differs in sights per day and time on the road, rising from Relaxed to Fast', () => {
    assert.ok(relaxed.activitiesPerDay < balanced.activitiesPerDay && balanced.activitiesPerDay < fast.activitiesPerDay);
    assert.ok(relaxed.intercityMinutes < balanced.intercityMinutes && balanced.intercityMinutes < fast.intercityMinutes);
  });

  it('estimates tiredness that rises with the pace', () => {
    assert.ok(relaxed.fatigue.score < balanced.fatigue.score && balanced.fatigue.score < fast.fatigue.score);
    assert.notEqual(relaxed.fatigue.level, fast.fatigue.level);
    assert.ok(options.every((option) => option.fatigue.basis === 'estimated'));
  });

  it('gives a budget range whose parts add up, and says what it leaves out', () => {
    for (const option of options) {
      const { lowInr, highInr, breakdown } = option.budget;
      assert.ok(lowInr > 0 && lowInr < highInr);
      assert.equal(lowInr, Object.values(breakdown).reduce((sum, [low]) => sum + low, 0));
      assert.equal(highInr, Object.values(breakdown).reduce((sum, [, high]) => sum + high, 0));
      assert.equal(option.budget.basis, 'estimated');
      assert.match(option.budget.excludes, /home/);
    }
    assert.ok(relaxed.budget.highInr < fast.budget.highInr, 'more cities and driving cost more');
  });

  it('explains the trade-offs in a few plain lines and never claims live or verified data', () => {
    for (const option of options) {
      assert.equal(option.tradeOffs.length, 3);
      assert.ok(option.bestFor.length > 0);
    }
    assert.match(fast.tradeOffs[2]!, /more sights/);
    assert.match(relaxed.tradeOffs[2]!, /fewer places/);
    assert.doesNotMatch(JSON.stringify(options.map((option) => [option.tradeOffs, option.bestFor, option.budget.excludes])), /live|real-time|guaranteed|verified/i);
  });
});

describe('cities the family named', () => {
  it('are in every option when the trip is long enough for them', () => {
    const named = planPacingOptions(trip({ days: 5, mustSee: [] }), ['jaipur', 'pushkar-ajmer'], 'standard', { keepAll: true });
    for (const option of named) assert.deepEqual(option.route.map((base) => base.cityId), ['jaipur', 'pushkar-ajmer'], option.pace);
  });
});
