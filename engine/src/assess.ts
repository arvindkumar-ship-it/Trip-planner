import { COMFORTABLE_STOPS } from './experience';
import type { City, Member, Pace, Place } from './model';
import type { DayAssessment, DayFlag, FatigueLevel, PlanAssessment, PlanDay, PlanVisit } from './plan';
import { toMinutes } from './time';

/**
 * Reads a finished plan and says how heavy each day is for this group. It
 * never changes the plan: the optimizer already spends each person's energy
 * budget (experience.ts); this is the plain-language layer on top, so a
 * family can see which days are heavy before they commit to them.
 *
 * Fatigue is a points score. Every term is stated here, so a result can be
 * checked by hand: the weights are judgement calls, kept in one place.
 *
 *   points = (road + early start + late return + sights + effort + heat − rest) × group load
 *
 * Low is under 6 points, Medium up to 9, High above 9.
 */

export const FATIGUE_THRESHOLDS = { medium: 6, high: 9 };

const ROAD_POINTS_PER_HOUR = 1;
/** [leave before this many minutes after midnight, points], strictest first. */
const EARLY_START_POINTS: Array<[number, number]> = [
  [6 * 60, 2],
  [7 * 60, 1],
];
/** [return after this many minutes after midnight, points], strictest first. */
const LATE_RETURN_POINTS: Array<[number, number]> = [
  [21 * 60, 2],
  [20 * 60, 1],
];
const POINTS_PER_SIGHT = 0.4;
/** Hours on site × the place's effort (0..1). */
const EFFORT_POINTS_PER_HOUR = 1;
const HEAT_COMFORT_C = 30;
const HEAT_SCALE_C = 5;
const REST_RECOVERY_POINTS_PER_HOUR = 1;
/** Extra load when the group has children, seniors or anyone with limited mobility: up to +30%. */
const GROUP_LOAD_AT_FULL = 0.3;

/** More than this on the road in a day is too much for a family. */
export const TRAVEL_LIMIT_MINUTES = 300;
/**
 * COMFORTABLE_STOPS counts every stop including lunch, and only sights are
 * counted here, hence the extra one. The limit follows the most relaxed person.
 */
const SIGHTS_ALLOWANCE = 1;
const PACE_ORDER: Pace[] = ['relaxed', 'balanced', 'packed'];

export function fatigueLevel(score: number): FatigueLevel {
  return score < FATIGUE_THRESHOLDS.medium ? 'low' : score <= FATIGUE_THRESHOLDS.high ? 'medium' : 'high';
}

export function sightLimit(members: Member[]): number {
  const slowest = PACE_ORDER.find((pace) => members.some((member) => member.pace === pace)) ?? 'balanced';
  return COMFORTABLE_STOPS[slowest] + SIGHTS_ALLOWANCE;
}

/** 0 for a group of fit adults, 1 when everyone is a child, a senior or has limited mobility. */
function groupLoad(members: Member[]): number {
  if (members.length === 0) return 0;
  const vulnerable = members.filter((member) => member.ageBand === 'senior' || member.ageBand === 'child' || member.mobility !== 'full');
  return vulnerable.length / members.length;
}

const pointsFor = (value: number, steps: Array<[number, number]>, below: boolean) =>
  steps.find(([edge]) => (below ? value < edge : value > edge))?.[1] ?? 0;

export function assessDay(day: PlanDay, places: Map<string, Place>, members: Member[]): DayAssessment {
  const visits = day.items.filter((item): item is PlanVisit => item.kind === 'visit');
  const sights = visits.filter((visit) => visit.category !== 'food');
  const hours = (visit: PlanVisit) => (toMinutes(visit.end) - toMinutes(visit.start)) / 60;

  const road = (day.travelMinutes / 60) * ROAD_POINTS_PER_HOUR;
  const early = pointsFor(toMinutes(day.leaveAt), EARLY_START_POINTS, true);
  const late = pointsFor(toMinutes(day.returnAt), LATE_RETURN_POINTS, false);
  const stops = sights.length * POINTS_PER_SIGHT;
  const effort = sights.reduce((sum, visit) => sum + (places.get(visit.placeId)?.effort ?? 0) * hours(visit) * EFFORT_POINTS_PER_HOUR, 0);
  const heat = sights.reduce(
    (sum, visit) => sum + (places.get(visit.placeId)?.outdoor ?? 0) * Math.max(0, (visit.temperatureC - HEAT_COMFORT_C) / HEAT_SCALE_C) * hours(visit),
    0,
  );
  const rest = day.items.reduce((sum, item) => (item.kind === 'rest' ? sum + ((toMinutes(item.end) - toMinutes(item.start)) / 60) * REST_RECOVERY_POINTS_PER_HOUR : sum), 0);

  const raw = Math.max(0, road + early + late + stops + effort + heat - rest);
  const score = Math.round(raw * (1 + GROUP_LOAD_AT_FULL * groupLoad(members)) * 10) / 10;

  const flags: DayFlag[] = [];
  if (day.travelMinutes > TRAVEL_LIMIT_MINUTES) flags.push({ kind: 'travel', minutes: day.travelMinutes, limit: TRAVEL_LIMIT_MINUTES });
  const limit = sightLimit(members);
  if (sights.length > limit) flags.push({ kind: 'activities', stops: sights.length, limit });

  return { fatigue: fatigueLevel(score), score, flags };
}

export function assessPlan(city: City, days: PlanDay[], members: Member[]): PlanAssessment {
  const places = new Map(city.places.map((place) => [place.id, place]));
  return { days: days.map((day) => assessDay(day, places, members)) };
}
