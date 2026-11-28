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
