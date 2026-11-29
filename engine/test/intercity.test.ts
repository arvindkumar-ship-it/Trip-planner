import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cities, DIRECT_ROADS, driveText, intercityLeg } from '../../catalog/src/index';
import { distanceKm } from '../src/environment';
import { trustOf } from '../src/model';

describe('place verification', () => {
  it('calls a place verified only when it names a source and a check date', () => {
    assert.equal(trustOf({}), 'curated');
    assert.equal(trustOf({ verification: { status: 'unverified' } }), 'curated');
    assert.equal(trustOf({ verification: { status: 'verified' } }), 'curated');
    assert.equal(trustOf({ verification: { status: 'verified', source: 'official site' } }), 'curated');
    assert.equal(trustOf({ verification: { status: 'verified', source: 'official site', lastChecked: 'last week' } }), 'curated');
    assert.equal(trustOf({ verification: { status: 'verified', source: 'official site', lastChecked: '2026-11-20' } }), 'verified');
  });

  it('never marks a catalogue place verified without a source and date', () => {
    for (const city of cities) {
      for (const place of city.places) {
        if (place.verification?.status === 'verified') {
          assert.equal(trustOf(place), 'verified', `${place.id} says verified but has no source or date`);
        }
      }
    }
  });
});

describe('intercity estimates', () => {
  const ids = cities.map((city) => city.id);

  it('only uses city ids that exist in the catalogue, each pair once', () => {
    const seen = new Set<string>();
    for (const [a, b] of DIRECT_ROADS) {
      assert.ok(ids.includes(a) && ids.includes(b), `${a} to ${b} names an unknown city`);
      assert.notEqual(a, b);
      const key = [a, b].sort().join('|');
      assert.ok(!seen.has(key), `${key} is listed twice`);
      seen.add(key);
    }
  });

  it('gives a drive for every pair of cities, the same both ways', () => {
    for (const a of ids) {
      for (const b of ids) {
        const there = intercityLeg(a, b);
        const back = intercityLeg(b, a);
        assert.ok(there && back, `${a} to ${b} has no estimate`);
        assert.equal(there.minutes, back.minutes);
        assert.equal(there.km, back.km);
        assert.equal(there.basis, 'estimated');
      }
    }
  });

  it('keeps each direct road plausible against the straight-line distance and a highway speed', () => {
    const base = new Map(cities.map((city) => [city.id, city.defaultBase]));
    for (const [a, b, km, minutes] of DIRECT_ROADS) {
      const line = distanceKm(base.get(a)!, base.get(b)!);
      assert.ok(km >= line * 0.95, `${a} to ${b}: ${km} km is shorter than the ${Math.round(line)} km straight line`);
      assert.ok(km <= line * 1.8, `${a} to ${b}: ${km} km is far longer than the ${Math.round(line)} km straight line`);
      const speed = km / (minutes / 60);
      assert.ok(speed >= 35 && speed <= 75, `${a} to ${b}: ${Math.round(speed)} km/h is not a believable average`);
      assert.equal(minutes % 5, 0);
    }
  });

  it('joins cities with no direct road through the quickest chain, and says so', () => {
    const direct = intercityLeg('jaipur', 'jodhpur');
    assert.deepEqual([direct?.direct, direct?.via], [true, []]);
    const chain = intercityLeg('jaipur', 'jaisalmer');
    assert.equal(chain?.direct, false);
    assert.deepEqual(chain?.via, ['jodhpur']);
    assert.equal(chain?.minutes, 330 + 285);
  });

  it('returns nothing for unknown cities and zero for staying put', () => {
    assert.equal(intercityLeg('jaipur', 'atlantis'), undefined);
    assert.equal(intercityLeg('jaipur', 'jaipur')?.minutes, 0);
  });

  it('writes drive times in plain words', () => {
    assert.equal(driveText(45), '45 min');
    assert.equal(driveText(120), '2 h');
    assert.equal(driveText(330), '5 h 30 min');
  });
});
