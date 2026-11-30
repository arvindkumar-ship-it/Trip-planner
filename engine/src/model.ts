/**
 * Core vocabulary of the planner. Times inside the engine are minutes after
 * midnight in the city's local time; dates are "YYYY-MM-DD".
 */

export const TAGS = [
  'history',
  'architecture',
  'spiritual',
  'photography',
  'views',
  'shopping',
  'crafts',
  'street-food',
  'fine-dining',
  'nature',
  'quiet',
  'adventure',
  'culture-show',
  'science',
  'kids',
] as const;

export type Tag = (typeof TAGS)[number];

/** 0 = Sunday ... 6 = Saturday, as in Date#getUTCDay. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type Category = 'fort' | 'palace' | 'temple' | 'museum' | 'market' | 'food' | 'nature' | 'viewpoint' | 'experience';

export interface TimeWindow {
  open: number;
  close: number;
}

/**
 * Where a place's details (timings, ticket price, coordinates) were last
 * checked. A place with no `verification` is unverified.
 */
export interface Verification {
  status: 'verified' | 'unverified';
  /** What it was checked against, for example "official site" or "on-site visit". */
  source?: string;
  /** Date of the check, "YYYY-MM-DD". */
  lastChecked?: string;
}

export interface Place {
  id: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
  category: Category;
  tags: Tag[];
  /** One or more daily windows; temples often close at midday. */
  hours: TimeWindow[];
  closedOn: Weekday[];
  /** Minutes on site: below `min` the visit is not worth it; `typical` is what most people spend. */
  visit: { min: number; typical: number };
  ticketInr: number;
  /** Share of the visit spent outdoors, 0..1. */
  outdoor: number;
  /** Physical effort of the visit (walking, climbing), 0..1. */
  effort: number;
  /** True when the visit needs steps or steep ramps a wheelchair cannot manage. */
  stepFree: boolean;
  /** Typical crowd level for each hour of the day, 0..1. */
  crowd: number[];
  /** Present for places that serve meals. */
  meal?: { pureVeg: boolean };
  description: string;
  /** Absent means unverified: the entry is curated by hand but not checked against a source. */
  verification?: Verification;
  /**
   * How much a first-time visitor would regret missing this place, 0..1 (Amber Fort is 1).
   * It keeps the landmarks in a plan for a family that has not said what it likes yet.
   */
  popularity?: number;
}

/**
 * What the app may say about a place's data: "verified" only when the entry
 * names its source and the date it was checked, otherwise "curated".
 */
export function trustOf(place: Pick<Place, 'verification'>): 'verified' | 'curated' {
  const check = place.verification;
  const dated = check?.lastChecked !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(check.lastChecked);
  return check?.status === 'verified' && Boolean(check.source) && dated ? 'verified' : 'curated';
}

export interface Climate {
  /** Typical daily [min, max] °C for each month, January first. */
  monthlyMinMaxC: Array<[number, number]>;
}

export interface City {
  id: string;
  name: string;
  defaultBase: { name: string; lat: number; lng: number };
  climate: Climate;
  /** Road congestion multiplier for each hour of the day (1 = free flow). */
  traffic: number[];
  places: Place[];
}

export type AgeBand = 'child' | 'teen' | 'adult' | 'senior';
export type Mobility = 'full' | 'limited' | 'wheelchair';
export type Pace = 'relaxed' | 'balanced' | 'packed';

export type TasteWeights = Record<Tag, number>;

export interface Member {
  id: string;
  name: string;
  ageBand: AgeBand;
  mobility: Mobility;
  pace: Pace;
  vegetarian: boolean;
  /** 0 = suffers in heat, 1 = does not mind it. */
  heatTolerance: number;
  /** 0 = hates crowds, 1 = does not mind them. */
  crowdTolerance: number;
  taste: TasteWeights;
  /** Places this person insists on (the whole group's must-sees are merged in by the planner). */
  mustSee?: string[];
}

export interface TripRequest {
  cityId: string;
  startDate: string;
  days: number;
  dayStart: number;
  dayEnd: number;
  base: { name: string; lat: number; lng: number };
  members: Member[];
  /** Places the group insists on. */
  mustSee: string[];
  /** Places the group never wants. */
  exclude: string[];
}

export type Depth = 'standard' | 'deep';
