import { allPlaces } from '@raahgir/catalog';
import { fitTaste, priorTaste, type City, type Comparison, type Depth, type Member, type Tag, type TripRequest } from '@raahgir/engine';
import { HttpError } from './http';
import * as v from './validation';

/** What the browser sends about one traveller. Taste is derived here, never trusted from the client. */
export interface MemberProfile {
  name: string;
  ageBand: Member['ageBand'];
  liked: Tag[];
  disliked: Tag[];
  comparisons: Comparison[];
}

const MAX_MEMBERS = 12;
/** The longest trip the engine plans; each workspace's plan sets its own limit below this. */
const MAX_DAYS = 10;
const MAX_COMPARISONS = 40;

export function parseProfile(value: unknown, field: string): MemberProfile {
  const json = v.object(value, field);
  return {
    name: v.string(json.name, `${field}.name`, 40),
    ageBand: v.ageBand(json.ageBand, `${field}.ageBand`),
    liked: v.list(json.liked, `${field}.liked`, 15, v.tag),
    disliked: v.list(json.disliked, `${field}.disliked`, 15, v.tag),
    comparisons: v.list(json.comparisons, `${field}.comparisons`, MAX_COMPARISONS, v.comparison),
  };
}

/**
 * Weights from stated likes plus every "this or that" answer, in any city:
 * a preference for forts over temples learned in Jaipur holds in Udaipur too.
 */
export function tasteOf(profile: MemberProfile) {
  return fitTaste(priorTaste(profile.ageBand, profile.liked, profile.disliked), profile.comparisons, allPlaces);
}

export function parsePlanRequest(value: unknown, city: City): { trip: TripRequest; depth: Depth } {
  const json = v.object(value, 'body');
  const placeId = (entry: unknown, field: string) => {
    const id = v.string(entry, field, 60);
    if (!city.places.some((place) => place.id === id)) throw new HttpError(400, `${field} is not a place in ${city.name}.`);
    return id;
  };

  const members = v.list(json.members, 'members', MAX_MEMBERS, (entry, field): Member => {
    const profile = parseProfile(entry, field);
    const member = v.object(entry, field);
    return {
      id: `m${field.match(/\d+/)?.[0] ?? '0'}`,
      name: profile.name,
      ageBand: profile.ageBand,
      mobility: v.mobility(member.mobility, `${field}.mobility`),
      pace: v.pace(member.pace, `${field}.pace`),
      vegetarian: v.boolean(member.vegetarian, `${field}.vegetarian`),
      heatTolerance: v.number(member.heatTolerance, `${field}.heatTolerance`, 0, 1),
      crowdTolerance: v.number(member.crowdTolerance, `${field}.crowdTolerance`, 0, 1),
      taste: tasteOf(profile),
      mustSee: v.list(member.mustSee, `${field}.mustSee`, 100, placeId),
    };
  });
  if (members.length === 0) throw new HttpError(400, 'members must list at least one traveller.');

  const dayStart = v.clock(json.dayStart ?? '08:30', 'dayStart');
  const dayEnd = v.clock(json.dayEnd ?? '21:00', 'dayEnd');
  if (dayEnd - dayStart < 4 * 60) throw new HttpError(400, 'dayEnd must be at least four hours after dayStart.');

  const base = json.base === undefined ? city.defaultBase : parseBase(json.base);
  return {
    trip: {
      cityId: city.id,
      startDate: v.date(json.startDate, 'startDate'),
      days: v.integer(json.days, 'days', 1, MAX_DAYS),
      dayStart,
      dayEnd,
      base,
      members,
      mustSee: v.list(json.mustSee, 'mustSee', 100, placeId),
      exclude: v.list(json.exclude, 'exclude', 20, placeId),
    },
    depth: v.depth(json.depth, 'depth'),
  };
}

function parseBase(value: unknown) {
  const json = v.object(value, 'base');
  return {
    name: v.string(json.name, 'base.name', 80),
    lat: v.number(json.lat, 'base.lat', -90, 90),
    lng: v.number(json.lng, 'base.lng', -180, 180),
  };
}
