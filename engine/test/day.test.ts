import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { temperatureC, travelMinutes } from '../src/environment';
import { evaluateDay, type DayContext } from '../src/groupDay';
import type { Member } from '../src/model';
import { simulateDay, type Stop } from '../src/schedule';
import { toMinutes } from '../src/time';
import { city, family, member, places } from './fixtures';

const go = (...ids: string[]): Stop[] => ids.map((placeId) => ({ kind: 'place', placeId }));

function context(members: Member[] = family, overrides: Partial<DayContext> = {}): DayContext {
  return {
    city,
    places,
    base: city.defaultBase,
    weekday: 5,
    month: 4,
    dayStart: toMinutes('08:30'),
    dayEnd: toMinutes('21:00'),
    delay: () => 1,
    members,
    nearby: new Map(city.places.map((place) => [place.id, city.places.filter((other) => other.id !== place.id)])),
    usedPlaceIds: new Set(),
    ...overrides,
  };
}

describe('environment', () => {
  it('is coolest at dawn and hottest mid-afternoon', () => {
    const may = 4;
    assert.equal(Math.round(temperatureC(city, may, toMinutes('06:00'))), 26);
    assert.equal(Math.round(temperatureC(city, may, toMinutes('15:00'))), 41);
    assert.ok(temperatureC(city, may, toMinutes('10:00')) < temperatureC(city, may, toMinutes('13:00')));
  });

  it('charges rush hour more than early morning for the same ride', () => {
    const [amber, base] = [places.get('amber-fort')!, city.defaultBase];
    assert.ok(travelMinutes(city, base, amber, toMinutes('18:00')) > travelMinutes(city, base, amber, toMinutes('07:00')));
  });
});

describe('schedule', () => {
  it('skips a place closed that weekday instead of pretending to visit it', () => {
    const monday = simulateDay(go('anokhi-museum'), { ...context(), weekday: 1 });
    assert.equal(monday.stops[0]?.status, 'closed-today');
  });

  it('waits for opening time and respects a midday temple closure', () => {
    const day = simulateDay(go('birla-mandir'), { ...context(), dayStart: toMinutes('12:30') });
    assert.equal(day.stops[0]?.start, toMinutes('16:00'));
  });

  it('drops a stop that can no longer get its minimum visit before closing', () => {
    const day = simulateDay(go('amber-fort'), { ...context(), dayStart: toMinutes('16:45') });
    assert.equal(day.stops[0]?.status, 'too-late');
  });
});

describe('group day', () => {
  it('sends a wheelchair user and a companion elsewhere when a place has steps', () => {
    const nani = member({ id: 'nani', ageBand: 'senior', mobility: 'wheelchair' });
    const evaluation = evaluateDay(go('amber-fort'), context([nani, ...family.slice(1)]));
    const split = evaluation.outcomes[0]?.split;

    assert.equal(split?.reason, 'access');
    assert.ok(split.memberIds.includes('nani'));
    assert.ok(split.memberIds.length >= 2, 'nobody in a wheelchair is left alone');
  });

  it('never leaves a child without an adult on either side of a split', () => {
    const members = [
      member({ id: 'kid', ageBand: 'child', liked: ['science'] }),
      member({ id: 'teen', ageBand: 'teen', liked: ['adventure'] }),
      member({ id: 'mom', ageBand: 'adult', liked: ['history'] }),
      member({ id: 'dad', ageBand: 'adult', liked: ['history'] }),
    ];
    const evaluation = evaluateDay(go('city-palace', 'jantar-mantar', 'hawa-mahal'), context(members));

    for (const { split } of evaluation.outcomes) {
      if (!split) continue;
      for (const side of [members.filter((m) => split.memberIds.includes(m.id)), members.filter((m) => !split.memberIds.includes(m.id))]) {
        if (side.some((m) => m.ageBand === 'child')) assert.ok(side.some((m) => m.ageBand === 'adult' || m.ageBand === 'senior'));
      }
    }
  });

  it('penalises a missed lunch', () => {
    const lateMorning = context(family, { dayStart: toMinutes('10:30') });
    const withLunch = evaluateDay(go('city-palace', 'lmb', 'albert-hall'), lateMorning);
    const without = evaluateDay(go('city-palace', 'albert-hall', 'jantar-mantar'), lateMorning);
    assert.ok(without.members.every((day) => day.missedLunch));
    assert.ok(withLunch.members.every((day) => !day.missedLunch));
  });

  it('prefers the cool morning for an exposed fort in May', () => {
    const fort = go('jaigarh-fort');
    const morning = evaluateDay(fort, context(family, { dayStart: toMinutes('08:30') }));
    const afternoon = evaluateDay(fort, context(family, { dayStart: toMinutes('13:30') }));
    assert.ok(morning.welfare > afternoon.welfare);
  });
});
