import type { AgeBand, Member, Mobility, Pace, Place } from './model';
import { interest } from './taste';

/**
 * How a visit feels to one person: enjoyment from their taste, reduced by
 * crowds, heat and tiredness. Energy is a per-person budget for the day that
 * effort and heat drain and rest restores; it is what makes the planner send
 * grandparents to a shaded café while the teenagers climb the ramparts.
 *
 * Units: utility is roughly 0..10 per visit; energy is 0..capacity.
 */

const BASE_CAPACITY: Record<AgeBand, number> = { child: 75, teen: 100, adult: 100, senior: 65 };
const PACE_FACTOR: Record<Pace, number> = { relaxed: 0.85, balanced: 1, packed: 1.2 };
const MOBILITY_CAPACITY: Record<Mobility, number> = { full: 1, limited: 0.75, wheelchair: 0.8 };
const MOBILITY_EFFORT: Record<Mobility, number> = { full: 1, limited: 1.5, wheelchair: 1 };

const BASE_DRAIN_PER_MIN = 0.08;
const EFFORT_DRAIN_PER_MIN = 0.25;
const TRAVEL_DRAIN_PER_MIN = 0.04;
const REST_RECOVERY_PER_MIN = 0.5;
const MEAL_RECOVERY = 12;

const TIRED_SHARE = 0.3;
const TIREDNESS_PENALTY = 5;
const STILL_FULL_PENALTY = 3;

/** Extra enjoyment, at full length and energy, of a landmark (popularity 1) over an ordinary stop. */
export const LANDMARK_BONUS = 3;

const HEAT_COMFORT_C = 28;
const HEAT_SCALE_C = 8;

export const MEAL_WINDOW = { from: 12 * 60, to: 14 * 60 + 30 };
/** Another meal sooner than this after the last one is unwelcome. */
export const MEAL_GAP_MINUTES = 180;

/** Stops per day a person enjoys before the day feels rushed. */
export const COMFORTABLE_STOPS: Record<Pace, number> = { relaxed: 4, balanced: 6, packed: 8 };
export const RUSHED_PENALTY_PER_STOP = 4;

export function energyCapacity(member: Member): number {
  return BASE_CAPACITY[member.ageBand] * PACE_FACTOR[member.pace] * MOBILITY_CAPACITY[member.mobility];
}

/** 0 when comfortable; around 1 for a heat-sensitive person fully outdoors at 36 °C. */
export function heatStress(member: Member, outdoorShare: number, temperatureC: number): number {
  return outdoorShare * (1 - member.heatTolerance) * Math.max(0, (temperatureC - HEAT_COMFORT_C) / HEAT_SCALE_C);
}

export function canAccess(member: Member, place: Place): boolean {
  return member.mobility !== 'wheelchair' || place.stepFree;
}

export interface VisitConditions {
  minutes: number;
  temperatureC: number;
  crowd: number;
  energy: number;
  inMealWindow: boolean;
  /** True when this person ate less than MEAL_GAP_MINUTES ago. */
  recentlyAte: boolean;
}

/** Utility of spending `conditions.minutes` at `place`, for one person. */
export function visitUtility(member: Member, place: Place, conditions: VisitConditions): number {
  if (!canAccess(member, place)) return -10;

  const energyShare = conditions.energy / energyCapacity(member);
  const durationFit = Math.sqrt(Math.min(1, conditions.minutes / place.visit.typical));
  const fatigue = clamp(energyShare / (TIRED_SHARE + 0.05), 0.3, 1);
  const enjoyment = (10 * interest(member.taste, place) + LANDMARK_BONUS * (place.popularity ?? 0)) * durationFit * fatigue;

  const crowdPenalty = 3 * conditions.crowd * (1 - member.crowdTolerance);
  const heatPenalty = 4 * heatStress(member, place.outdoor, conditions.temperatureC);
  const tiredness = TIREDNESS_PENALTY * clamp((TIRED_SHARE - energyShare) / TIRED_SHARE, 0, 2);
  return enjoyment - crowdPenalty - heatPenalty - tiredness + mealValue(member, place, conditions);
}

/** Energy after the visit. */
export function energyAfterVisit(member: Member, place: Place, minutes: number, temperatureC: number, energy: number): number {
  const effort = Math.min(1, place.effort * MOBILITY_EFFORT[member.mobility]);
  const perMinute = (BASE_DRAIN_PER_MIN + EFFORT_DRAIN_PER_MIN * effort) * (1 + heatStress(member, place.outdoor, temperatureC));
  const recovered = place.meal ? MEAL_RECOVERY : 0;
  return Math.min(energyCapacity(member), energy - perMinute * minutes + recovered);
}

export function energyAfterTravel(energy: number, minutes: number): number {
  return energy - TRAVEL_DRAIN_PER_MIN * minutes;
}

export function energyAfterRest(member: Member, energy: number, minutes: number): number {
  return Math.min(energyCapacity(member), energy + REST_RECOVERY_PER_MIN * minutes);
}

/** A sit-down break near the group (café, shaded garden): mild pleasure and recovery. */
export const NEARBY_REST_UTILITY = 1.5;

function mealValue(member: Member, place: Place, conditions: VisitConditions): number {
  if (!place.meal) return 0;
  if (conditions.recentlyAte) return -STILL_FULL_PENALTY;
  const dietPenalty = member.vegetarian && !place.meal.pureVeg ? 1.5 : 0;
  return (conditions.inMealWindow ? 4 : 1) - dietPenalty;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
