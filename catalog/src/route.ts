import { planTrip, toClock, toMinutes, type City, type Depth, type Plan, type TripRequest } from '@raahgir/engine';
import { findCity } from './index';
import { driveText, intercityLeg, type IntercityLeg } from './intercity';

/**
 * Multi-city Rajasthan trips: a route is an ordered list of bases (the city
 * the family sleeps in) with the nights spent in each. The rules below keep
 * a route realistic; planning runs the single-city planner once per base and
 * adds the drive between bases using the estimated times in `intercity.ts`.
 * Nothing here changes a route it is given: it reports problems and, for the
 * ones that make a route unrealistic, refuses to plan.
 */

export const MIN_NIGHTS_PER_BASE = 2;
/** A drive longer than this is flagged as a heavy day (5 hours, in minutes). */
export const LONG_TRANSFER_MINUTES = 300;
/** A drive longer than this leaves the arrival day free of sightseeing. */
const TRAVEL_ONLY_MINUTES = 240;
/** Drive times are stretched by the planner's own slack, plus time to reach the hotel and settle in. */
const DRIVE_SLACK = 1.15;
const SETTLE_IN_MINUTES = 45;
/** Sightseeing on an arrival day needs at least this long before the day ends. */
const MIN_SIGHTSEEING_MINUTES = 180;

export interface RouteBase {
  cityId: string;
  nights: number;
}

export interface RouteIssue {
  /** "block" makes the route unrealistic and stops planning; "warn" is shown to the traveller. */
  severity: 'block' | 'warn';
  code: 'empty-route' | 'unknown-city' | 'no-road' | 'too-many-bases' | 'too-few-nights' | 'long-transfer' | 'repeat-base';
  /** Plain-language message for the traveller. */
  message: string;
  /** Position of the base the issue is about, counting from 0. */
  base?: number;
}

/** The most bases a trip of this many days can sensibly have. */
export function maxBases(days: number): number {
  if (days <= 4) return 1;
  if (days <= 7) return 3;
  if (days <= 12) return 4;
  if (days <= 16) return 5;
  return 6;
}

/** A trip of `nights` nights lasts one day more. */
export const tripDays = (route: RouteBase[]): number => route.reduce((sum, base) => sum + base.nights, 0) + 1;

/** Splits a trip of `days` days evenly across cities, giving any spare night to the earliest ones. */
export function evenRoute(cityIds: string[], days: number): RouteBase[] {
  const nights = days - 1;
  return cityIds.map((cityId, index) => ({
    cityId,
    nights: Math.floor(nights / cityIds.length) + (index < nights % cityIds.length ? 1 : 0),
  }));
}

function nameOf(cityId: string): string {
  return findCity(cityId)?.name ?? cityId;
}

export function checkRoute(route: RouteBase[]): RouteIssue[] {
  if (route.length === 0) return [{ severity: 'block', code: 'empty-route', message: 'Add at least one city to the trip.' }];

  const issues: RouteIssue[] = [];
  const days = tripDays(route);

  route.forEach((base, index) => {
    if (!findCity(base.cityId)) {
      issues.push({ severity: 'block', code: 'unknown-city', message: `${base.cityId} is not a city Raahgir plans yet.`, base: index });
    }
  });
  if (issues.length > 0) return issues;

  if (route.length > maxBases(days)) {
    const limit = maxBases(days);
    issues.push({
      severity: 'block',
      code: 'too-many-bases',
      message: `${route.length} cities in ${days} days is too many. Choose at most ${limit} ${limit === 1 ? 'city' : 'cities'}, or add days.`,
    });
  }

  if (route.length > 1) {
    route.forEach((base, index) => {
      if (base.nights < MIN_NIGHTS_PER_BASE) {
        issues.push({
          severity: 'block',
          code: 'too-few-nights',
          message: `${nameOf(base.cityId)} has ${base.nights} ${base.nights === 1 ? 'night' : 'nights'}. Stay at least ${MIN_NIGHTS_PER_BASE} nights in each city so the trip is not all packing and driving.`,
          base: index,
        });
      }
    });
  }

  route.forEach((base, index) => {
    if (route.findIndex((other) => other.cityId === base.cityId) !== index) {
      issues.push({ severity: 'warn', code: 'repeat-base', message: `${nameOf(base.cityId)} appears more than once, which means driving back over the same road.`, base: index });
    }
  });

  for (let index = 1; index < route.length; index += 1) {
    const from = route[index - 1]!.cityId;
    const to = route[index]!.cityId;
    if (from === to) continue;
    const leg = intercityLeg(from, to);
    if (!leg) {
      issues.push({ severity: 'block', code: 'no-road', message: `No road estimate between ${nameOf(from)} and ${nameOf(to)}.`, base: index });
    } else if (leg.minutes > LONG_TRANSFER_MINUTES) {
      const through = leg.via.length > 0 ? ` through ${leg.via.map(nameOf).join(' and ')}` : '';
      issues.push({
        severity: 'warn',
        code: 'long-transfer',
        message: `${nameOf(from)} to ${nameOf(to)} is about ${driveText(leg.minutes)} by road${through} (estimated). That day will be mostly driving.`,
        base: index,
      });
    }
  }

  return issues;
}

export class RouteError extends Error {
  constructor(readonly issues: RouteIssue[]) {
    super(issues.filter((issue) => issue.severity === 'block').map((issue) => issue.message).join(' '));
    this.name = 'RouteError';
  }
}

export interface Transfer {
  date: string;
  fromCityId: string;
  drive: IntercityLeg;
  leaveAt: string;
  arriveAt: string;
  /** The arrival day's sightseeing, or null when the drive is long enough that the day is for travel only. */
  plan: Plan | null;
}

export interface RouteLeg {
  cityId: string;
  cityName: string;
  startDate: string;
  endDate: string;
  nights: number;
  /** How the family got here from the previous base; absent for the first base. */
  transfer?: Transfer;
  /** The days in this base after the arrival day (all of them for the first base). */
  plan: Plan | null;
}

export interface MultiCityPlan {
  startDate: string;
  days: number;
  legs: RouteLeg[];
  /** Warnings only: a route with blocking issues is never planned. */
  issues: RouteIssue[];
  roadMinutes: number;
}

const addDays = (date: string, count: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);

const visitedIds = (plan: Plan | null): string[] =>
  (plan?.days ?? []).flatMap((day) => day.items.flatMap((item) => (item.kind === 'visit' ? [item.placeId] : [])));

export interface PlanOptions {
  /** Later departure for a driving day, by date ("YYYY-MM-DD") to minutes after midnight. Other days use the request's day start. */
  leaveAt?: Record<string, number>;
}

/**
 * Plans every base of a route. `request.cityId`, `days`, `startDate` and
 * `base` are taken from the route; everything else (travellers, must-sees,
 * exclusions, day hours) is used as given. Throws RouteError when the route
 * breaks a blocking rule.
 */
export function planMultiCity(route: RouteBase[], request: TripRequest, depth: Depth, options: PlanOptions = {}): MultiCityPlan {
  const issues = checkRoute(route);
  if (issues.some((issue) => issue.severity === 'block')) throw new RouteError(issues);

  const days = tripDays(route);
  const legs: RouteLeg[] = [];
  const used = new Set<string>();
  let offset = 0;

  route.forEach((entry, index) => {
    const city = findCity(entry.cityId) as City;
    const last = index === route.length - 1;
    const stayDays = entry.nights + (last ? 1 : 0);
    const startDate = addDays(request.startDate, offset);
    const exclude = (): string[] => [...request.exclude, ...used];
    const forCity = (patch: Partial<TripRequest>): TripRequest => ({ ...request, cityId: city.id, base: city.defaultBase, exclude: exclude(), ...patch });

    let transfer: Transfer | undefined;
    let restFrom = offset;
    if (index > 0) {
      const from = route[index - 1]!.cityId;
      const drive = intercityLeg(from, city.id) as IntercityLeg;
      const departure = options.leaveAt?.[startDate] ?? request.dayStart;
      const driveMinutes = Math.round(drive.minutes * DRIVE_SLACK);
      const arrival = Math.ceil((departure + driveMinutes + SETTLE_IN_MINUTES) / 15) * 15;
      const canSightsee = drive.minutes <= TRAVEL_ONLY_MINUTES && request.dayEnd - arrival >= MIN_SIGHTSEEING_MINUTES;
      const arrivalPlan = canSightsee ? planTrip(city, forCity({ startDate, days: 1, dayStart: arrival }), depth) : null;
      visitedIds(arrivalPlan).forEach((id) => used.add(id));
      transfer = { date: startDate, fromCityId: from, drive, leaveAt: toClock(departure), arriveAt: toClock(Math.min(arrival, toMinutes('23:59'))), plan: arrivalPlan };
      restFrom = offset + 1;
    }

    const restDays = stayDays - (index > 0 ? 1 : 0);
    const plan = restDays > 0 ? planTrip(city, forCity({ startDate: addDays(request.startDate, restFrom), days: restDays }), depth) : null;

    legs.push({
      cityId: city.id,
      cityName: city.name,
      startDate,
      endDate: addDays(request.startDate, offset + stayDays - 1),
      nights: entry.nights,
      ...(transfer ? { transfer } : {}),
      plan,
    });
    offset += entry.nights;
    // Places seen on an arrival day are only kept out of the rest of that same base.
    used.clear();
  });

  return {
    startDate: request.startDate,
    days,
    legs,
    issues,
    roadMinutes: legs.reduce((sum, leg) => sum + (leg.transfer?.drive.minutes ?? 0), 0),
  };
}
