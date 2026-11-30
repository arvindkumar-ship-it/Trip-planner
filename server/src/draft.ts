import { TAGS, type AgeBand, type Comparison, type Depth, type Mobility, type Pace, type Tag } from '@raahgir/engine';
import { allPlaces, cities, findCity } from '@raahgir/catalog';
import { HttpError } from './http';
import * as v from './validation';

/**
 * A trip draft as the web app edits it: per-person feelings and "this or that"
 * answers rather than weights. Drafts are stored as-is so a trip can be
 * reopened and replanned; they are cleaned field by field on the way in, and
 * the engine only ever sees weights the server computed (see requests.ts).
 */

export type TagFeeling = 'like' | 'dislike';

export interface DraftMember {
  key: string;
  name: string;
  ageBand: AgeBand;
  mobility: Mobility;
  pace: Pace;
  vegetarian: boolean;
  heatTolerance: number;
  crowdTolerance: number;
  feelings: Partial<Record<Tag, TagFeeling>>;
  comparisons: Comparison[];
  /** Places this traveller insists on; absent in older saved trips. */
  mustSee?: string[];
}

export interface DraftTrip {
  cityId: string;
  startDate: string;
  days: number;
  dayStart: string;
  dayEnd: string;
  mustSee: string[];
  exclude: string[];
  depth: Depth;
  members: DraftMember[];
  /** Where the family starts from ("Delhi", "Jaipur Junction"), as typed. Absent in older trips. */
  origin?: string;
  /** How the family likes to spend: it decides which hotels are suggested. Absent in older trips. */
  budget?: Budget;
  /** Cities the family picked, in the order they would like to see them. Absent means the start city first, then the cities of their must-sees, then the classic circuit. */
  cityIds?: string[];
}

export type Budget = 'simple' | 'comfortable' | 'luxury';
export const BUDGETS: readonly Budget[] = ['simple', 'comfortable', 'luxury'];

const MAX_MEMBERS = 12;
/** A multi-city journey needs room: two nights in each city (catalog route rules). The workspace's plan may allow fewer. */
const MAX_DAYS = 10;

export function sanitizeMember(value: unknown, field: string): DraftMember {
  const json = v.object(value, field);
  const feelingsIn = json.feelings === undefined ? {} : v.object(json.feelings, `${field}.feelings`);
  const feelings: Partial<Record<Tag, TagFeeling>> = {};
  for (const [tag, feeling] of Object.entries(feelingsIn)) {
    if (!TAGS.includes(tag as Tag)) throw new HttpError(400, `${field}.feelings has an unknown tag "${tag.slice(0, 30)}".`);
    feelings[tag as Tag] = v.oneOf(feeling, `${field}.feelings.${tag}`, ['like', 'dislike'] as const);
  }
  const comparisons = v.list(json.comparisons, `${field}.comparisons`, 40, v.comparison);
  // Answers from any city are kept: saved travellers carry them from trip to trip.
  for (const comparison of comparisons) {
    if (!allPlaces.has(comparison.preferred) || !allPlaces.has(comparison.other)) throw new HttpError(400, `${field}.comparisons mentions a place Raahgir does not know.`);
  }
  return {
    key: json.key === undefined ? `member-${Math.random().toString(36).slice(2, 10)}` : v.string(json.key, `${field}.key`, 80),
    name: v.string(json.name, `${field}.name`, 40),
    ageBand: v.ageBand(json.ageBand, `${field}.ageBand`),
    mobility: v.mobility(json.mobility, `${field}.mobility`),
    pace: v.pace(json.pace, `${field}.pace`),
    vegetarian: v.boolean(json.vegetarian, `${field}.vegetarian`),
    heatTolerance: v.number(json.heatTolerance, `${field}.heatTolerance`, 0, 1),
    crowdTolerance: v.number(json.crowdTolerance, `${field}.crowdTolerance`, 0, 1),
    feelings,
    comparisons,
  };
}

export function sanitizeDraft(value: unknown): DraftTrip {
  const json = v.object(value, 'draft');
  const city = findCity(v.string(json.cityId, 'draft.cityId', 40));
  if (!city) throw new HttpError(400, 'draft.cityId is not a city Raahgir plans yet.');
  // Must-sees may be in any city: a multi-city trip plans each one in its own city.
  const placeId = (entry: unknown, field: string) => {
    const id = v.string(entry, field, 60);
    if (!allPlaces.has(id)) throw new HttpError(400, `${field} is not a place Raahgir knows.`);
    return id;
  };
  const cityId = (entry: unknown, field: string) => {
    const id = v.string(entry, field, 40);
    if (!findCity(id)) throw new HttpError(400, `${field} is not a city Raahgir plans yet.`);
    return id;
  };
  const members = v.list(json.members, 'draft.members', MAX_MEMBERS, (entry, field): DraftMember => ({
    ...sanitizeMember(entry, field),
    mustSee: v.list(v.object(entry, field).mustSee, `${field}.mustSee`, 100, placeId),
  }));
  if (members.length === 0) throw new HttpError(400, 'Add at least one traveller.');
  const dayStart = v.string(json.dayStart, 'draft.dayStart', 5);
  const dayEnd = v.string(json.dayEnd, 'draft.dayEnd', 5);
  v.clock(dayStart, 'draft.dayStart');
  v.clock(dayEnd, 'draft.dayEnd');
  return {
    cityId: city.id,
    startDate: v.date(json.startDate, 'draft.startDate'),
    days: v.integer(json.days, 'draft.days', 1, MAX_DAYS),
    dayStart,
    dayEnd,
    mustSee: v.list(json.mustSee, 'draft.mustSee', 100, placeId),
    exclude: v.list(json.exclude, 'draft.exclude', 20, placeId),
    depth: v.depth(json.depth, 'draft.depth'),
    members,
    ...(json.origin === undefined || json.origin === '' ? {} : { origin: v.string(json.origin, 'draft.origin', 80) }),
    ...(json.budget === undefined ? {} : { budget: v.oneOf(json.budget, 'draft.budget', BUDGETS) }),
    ...(json.cityIds === undefined ? {} : { cityIds: [...new Set(v.list(json.cityIds, 'draft.cityIds', 8, cityId))] }),
  };
}

/** The cities a trip's options are planned over, in order: see DraftTrip.cityIds. */
export function routeCitiesOf(draft: DraftTrip, circuit: readonly string[]): string[] {
  if (draft.cityIds && draft.cityIds.length > 0) return draft.cityIds;
  const mustSeeCities = [...draft.mustSee, ...draft.members.flatMap((member) => member.mustSee ?? [])]
    .map((id) => cities.find((city) => city.places.some((place) => place.id === id))?.id)
    .filter((id): id is string => Boolean(id));
  return [...new Set([draft.cityId, ...mustSeeCities, ...circuit])];
}

const tagsFelt = (member: DraftMember, feeling: TagFeeling) => (Object.keys(member.feelings) as Tag[]).filter((tag) => member.feelings[tag] === feeling);

/** The engine request body for a draft, in exactly the shape POST /api/plans accepts. */
export function planBodyOf(draft: DraftTrip, depth: Depth) {
  const here = new Set(findCity(draft.cityId)?.places.map((place) => place.id) ?? []);
  const inCity = (ids: string[]) => ids.filter((id) => here.has(id));
  return {
    cityId: draft.cityId,
    startDate: draft.startDate,
    days: draft.days,
    dayStart: draft.dayStart,
    dayEnd: draft.dayEnd,
    mustSee: inCity(draft.mustSee),
    exclude: inCity(draft.exclude),
    depth,
    members: draft.members.map((member) => ({
      name: member.name,
      ageBand: member.ageBand,
      liked: tagsFelt(member, 'like'),
      disliked: tagsFelt(member, 'dislike'),
      comparisons: member.comparisons,
      mobility: member.mobility,
      pace: member.pace,
      vegetarian: member.vegetarian,
      heatTolerance: member.heatTolerance,
      crowdTolerance: member.crowdTolerance,
      mustSee: inCity(member.mustSee ?? []),
    })),
  };
}
