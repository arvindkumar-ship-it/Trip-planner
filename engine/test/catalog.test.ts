import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cities } from '../../catalog/src/index';
import { distanceKm, travelMinutes } from '../src/environment';
import { TAGS } from '../src/model';
import { planTrip } from '../src/planner';
import { toMinutes } from '../src/time';
import { trip } from './fixtures';

/** Hand-entered city data is checked here so a typo fails the build, not a family's day. */

const CATEGORIES = new Set(['fort', 'palace', 'temple', 'museum', 'market', 'food', 'nature', 'viewpoint', 'experience']);
const FARTHEST_DAY_TRIP_KM = 110;

describe('catalogue', () => {
  it('has unique city ids', () => {
    const ids = cities.map((city) => city.id);
    assert.equal(new Set(ids).size, ids.length);
  });

  it('has place ids unique across every city, so taste answers carry between cities', () => {
    const seen = new Map<string, string>();
    for (const city of cities) {
      for (const place of city.places) {
        assert.ok(!seen.has(place.id), `${place.id} is in both ${seen.get(place.id)} and ${city.id}`);
        seen.set(place.id, city.id);
      }
    }
  });

  for (const city of cities) {
    describe(city.name, () => {
      it('has a full climate and traffic table', () => {
        assert.equal(city.climate.monthlyMinMaxC.length, 12);
        for (const [low, high] of city.climate.monthlyMinMaxC) assert.ok(low < high, `${city.id} climate ${low}..${high}`);
        assert.equal(city.traffic.length, 24);
        for (const factor of city.traffic) assert.ok(factor >= 1 && factor <= 2, `${city.id} traffic ${factor}`);
      });

      it('has unique place ids, all of them valid', () => {
        const ids = city.places.map((place) => place.id);
        assert.equal(new Set(ids).size, ids.length, `${city.id} has a duplicate place id`);
        for (const place of city.places) {
          const where = `${city.id}/${place.id}`;
          assert.ok(CATEGORIES.has(place.category), `${where} category`);
          assert.ok(place.tags.length > 0, `${where} has no tags`);
          for (const tag of place.tags) assert.ok((TAGS as readonly string[]).includes(tag), `${where} tag ${tag}`);
          assert.equal(place.crowd.length, 24, `${where} crowd curve`);
          for (const level of place.crowd) assert.ok(level >= 0 && level <= 1, `${where} crowd ${level}`);
          for (const share of [place.outdoor, place.effort]) assert.ok(share >= 0 && share <= 1, `${where} share ${share}`);
          assert.ok(place.visit.min > 0 && place.visit.min <= place.visit.typical, `${where} visit`);
          assert.ok(place.ticketInr >= 0, `${where} ticket`);
          assert.ok(place.description.length > 10, `${where} description`);
          if (place.category === 'food') assert.ok(place.meal, `${where} is food without a meal`);
        }
      });

      it('has opening windows in order that fit a minimum visit', () => {
        for (const place of city.places) {
          const where = `${city.id}/${place.id}`;
          assert.ok(place.hours.length > 0, `${where} has no hours`);
          let previousClose = -1;
          for (const window of place.hours) {
            assert.ok(window.open > previousClose && window.open < window.close, `${where} windows`);
            previousClose = window.close;
          }
          const longest = Math.max(...place.hours.map((window) => window.close - window.open));
          assert.ok(longest >= place.visit.min, `${where} cannot fit its minimum visit`);
        }
      });

      it('keeps every place within a day trip of the base', () => {
        for (const place of city.places) {
          const km = distanceKm(city.defaultBase, place);
          assert.ok(km <= FARTHEST_DAY_TRIP_KM, `${city.id}/${place.id} is ${Math.round(km)} km from the base`);
        }
      });

      it('has enough sights and meals to plan with', () => {
        assert.ok(city.places.filter((place) => place.category !== 'food').length >= 5, `${city.id} sights`);
        assert.ok(city.places.filter((place) => place.category === 'food').length >= 2, `${city.id} meals`);
        assert.ok(city.places.some((place) => place.meal?.pureVeg), `${city.id} has no pure-veg meal`);
      });

      it('plans a day', () => {
        const plan = planTrip(city, trip({ cityId: city.id, days: 1, base: city.defaultBase, mustSee: [] }), 'standard');
        assert.equal(plan.days.length, 1);
        assert.ok(plan.days[0]!.items.some((item) => item.kind === 'visit'), `${city.id} planned no visit`);
      });
    });
  }
});

describe('out-of-town travel', () => {
  const find = (cityId: string, placeId: string) => {
    const city = cities.find((entry) => entry.id === cityId)!;
    return { city, place: city.places.find((entry) => entry.id === placeId)! };
  };

  it('drives to the Sam dunes in under two hours', () => {
    const { city, place } = find('jaisalmer', 'sam-dunes');
    const minutes = travelMinutes(city, city.defaultBase, place, toMinutes('15:00'));
    assert.ok(minutes > 45 && minutes < 120, `Sam takes ${minutes} min`);
  });

  it('drives from Udaipur to Kumbhalgarh in about two hours, not three and a half', () => {
    const { city, place } = find('udaipur', 'kumbhalgarh-fort');
    const minutes = travelMinutes(city, city.defaultBase, place, toMinutes('08:30'));
    assert.ok(minutes > 90 && minutes < 150, `Kumbhalgarh takes ${minutes} min`);
  });

  it('leaves short city legs to the town model, rush hour included', () => {
    const { city, place } = find('jaipur', 'hawa-mahal');
    assert.ok(travelMinutes(city, city.defaultBase, place, toMinutes('18:00')) > travelMinutes(city, city.defaultBase, place, toMinutes('07:00')));
  });
});
