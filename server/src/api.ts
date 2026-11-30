import { allPlaces, cities, findCity, guideOf, PHOTO_FILES } from '@raahgir/catalog';
import { nextPair, toClock, topTags, trustOf, type City, type Place } from '@raahgir/engine';
import { HttpError } from './http';
import type { PlanPool } from './planPool';
import { parsePlanRequest, parseProfile, tasteOf } from './requests';
import * as v from './validation';

/** The three things the app does: describe cities, learn a taste, plan a trip. */

export function listCities() {
  return cities.map((city) => ({
    id: city.id,
    name: city.name,
    defaultBase: city.defaultBase,
    places: city.places.map((place) => ({ ...placeCard(place), nearbyFood: nearbyFood(city, place) })),
  }));
}

export function nextQuestion(body: unknown) {
  const json = v.object(body, 'body');
  const city = cityFrom(json.cityId);
  const profile = parseProfile(json.profile, 'profile');
  const taste = tasteOf(profile);
  const sights = city.places.filter((place) => place.category !== 'food');
  const pair = nextPair(taste, profile.comparisons, sights, allPlaces);

  return { pair: pair?.map(placeCard) ?? null, topTags: topTags(taste, 4) };
}

export async function createPlan(body: unknown, pool: PlanPool) {
  const json = v.object(body, 'body');
  const city = cityFrom(json.cityId);
  const { trip, depth } = parsePlanRequest(json, city);
  return pool.plan(trip, depth);
}

function cityFrom(value: unknown): City {
  const city = findCity(v.string(value, 'cityId', 40));
  if (!city) throw new HttpError(404, 'Unknown city.');
  return city;
}

function placeCard(place: Place) {
  return {
    id: place.id,
    name: place.name,
    area: place.area,
    lat: place.lat,
    lng: place.lng,
    category: place.category,
    tags: place.tags,
    description: place.description,
    ticketInr: place.ticketInr,
    stepFree: place.stepFree,
    hours: place.hours.map((window) => `${toClock(window.open)}–${toClock(window.close)}`),
    /** Opening windows in minutes after midnight, so a client can say "open now". */
    windows: place.hours.map((window) => ({ open: window.open, close: window.close })),
    closedOn: place.closedOn,
    visitMinutes: place.visit.typical,
    effort: place.effort,
    outdoor: place.outdoor,
    /** Typical crowd for each hour 0..23. A typical day, not a live count. */
    crowd: place.crowd,
    popularity: place.popularity ?? 0,
    trust: trustOf(place),
    guide: guideOf(place.id),
    /** A Wikimedia Commons file picked by hand; others are looked up through /api/photos. */
    photoFile: PHOTO_FILES[place.id] ?? null,
  };
}

const KM_PER_DEGREE = 111.32;
function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = (a.lat - b.lat) * KM_PER_DEGREE;
  const dLng = (a.lng - b.lng) * KM_PER_DEGREE * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot(dLat, dLng);
}

/** Up to three places to eat within 4 km of a sight, nearest first. */
function nearbyFood(city: City, place: Place): Array<{ id: string; name: string; km: number; pureVeg: boolean }> {
  if (place.category === 'food') return [];
  return city.places
    .filter((candidate) => candidate.meal && candidate.id !== place.id)
    .map((candidate) => ({ id: candidate.id, name: candidate.name, km: Math.round(distanceKm(candidate, place) * 10) / 10, pureVeg: candidate.meal?.pureVeg ?? false }))
    .filter((candidate) => candidate.km <= 4)
    .sort((a, b) => a.km - b.km)
    .slice(0, 3);
}
