import { allPlaces, cities, findCity } from '@raahgir/catalog';
import { nextPair, toClock, topTags, type City, type Place } from '@raahgir/engine';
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
    places: city.places.map(placeCard),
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
    category: place.category,
    tags: place.tags,
    description: place.description,
    ticketInr: place.ticketInr,
    stepFree: place.stepFree,
    hours: place.hours.map((window) => `${toClock(window.open)}–${toClock(window.close)}`),
  };
}
