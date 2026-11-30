import { toMinutes, type Depth, type Member, type Pace, type PlanDay, type TripRequest } from '@raahgir/engine';
import { driveText } from './intercity';
import { checkRoute, evenRoute, maxBases, MIN_NIGHTS_PER_BASE, planMultiCity, type MultiCityPlan, type RouteBase, type RouteIssue } from './route';
import { findCity } from './index';

/**
 * The three pacing options offered for one trip: Relaxed, Balanced and Fast.
 * They differ in how many cities the trip visits, how long the family stays
 * in each, how many sights a day, how much time is spent on the road, how
 * tiring the days are likely to be, and what it will cost.
 *
 * Every figure here is an estimate from curated data: drive times from
 * `intercity.ts`, costs from the rates below, tiredness from a simple score.
 * None of it is live, measured or verified, and screens should say
 * "Estimated" next to it.
 */

export type PacingId = 'relaxed' | 'balanced' | 'fast';

/** The cities offered when the traveller has not picked any: a classic circuit, each neighbour a direct road. */
export const CLASSIC_CIRCUIT = ['jaipur', 'pushkar-ajmer', 'udaipur', 'jodhpur', 'jaisalmer'];

/** Our own planning rates in rupees, a low and a high figure each. Review before relying on the totals. */
export const COST_RATES = {
  roomNightInr: { low: 1800, high: 3500 },
  foodPerPersonDayInr: { low: 600, high: 1300 },
  carPerKmInr: { low: 12, high: 16 },
  localCarPerDayInr: { low: 1000, high: 2000 },
  /** People who share one room and one car. */
  peoplePerRoom: 3,
  peoplePerCar: 4,
};

/** Day-load weights behind the fatigue level. */
const LOAD = { driveHour: 1, visit: 0.6, localTravelHour: 0.5 };
const FATIGUE_LEVELS = { mediumFrom: 5, highFrom: 7.5 };

const PACE_ORDER: Pace[] = ['relaxed', 'balanced', 'packed'];

interface Shape {
  label: 'Relaxed' | 'Balanced' | 'Fast';
  /** Share of the most cities the trip could sensibly have. */
  baseShare: number;
  /** Pace for the whole group: slower than a person's own is never raised, and Fast lifts only fit adults and teens. */
  paceCap: Pace;
  dayStartNotBefore?: string;
  dayEndNotAfter?: string;
  bestFor: string;
}

const SHAPES: Record<PacingId, Shape> = {
  relaxed: {
    label: 'Relaxed',
    baseShare: 1 / 3,
    paceCap: 'relaxed',
    dayStartNotBefore: '09:30',
    dayEndNotAfter: '18:30',
    bestFor: 'Families with children or elders, or anyone who likes slow mornings.',
  },
  balanced: {
    label: 'Balanced',
    baseShare: 2 / 3,
    paceCap: 'balanced',
    dayStartNotBefore: '09:00',
    dayEndNotAfter: '20:00',
    bestFor: 'Most families: a few cities, with rest built in.',
  },
  fast: {
    label: 'Fast',
    baseShare: 1,
    paceCap: 'packed',
    bestFor: 'Fit travellers who want to see the most in the days they have.',
  },
};

export type FatigueLevel = 'Low' | 'Medium' | 'High';

export interface PacingOption {
  pace: PacingId;
  /** The request this option was planned from: the traveller's request with the option's pace and day hours applied. */
  request: TripRequest;
  label: Shape['label'];
  route: RouteBase[];
  bases: number;
  nightsPerBase: { min: number; max: number };
  plan: MultiCityPlan;
  /** Average sights per day over the whole trip. */
  activitiesPerDay: number;
  intercityMinutes: number;
  localTravelMinutes: number;
  fatigue: { level: FatigueLevel; score: number; basis: 'estimated' };
  budget: {
    lowInr: number;
    highInr: number;
    breakdown: { stay: [number, number]; food: [number, number]; transport: [number, number]; tickets: [number, number] };
    /** What the figures leave out. */
    excludes: string;
    basis: 'estimated';
  };
  bestFor: string;
  tradeOffs: string[];
  issues: RouteIssue[];
}

const round50 = (value: number): number => Math.round(value / 50) * 50;

function baseCount(days: number, available: number, share: number): number {
  const nights = days - 1;
  const most = Math.max(1, Math.min(maxBases(days), Math.floor(nights / MIN_NIGHTS_PER_BASE), available));
  return Math.max(1, Math.round(most * share));
}

/**
 * Relaxed and Balanced slow anyone who is quicker than the option. Fast speeds
 * up only adults and teens with full mobility; children, seniors and anyone
 * with limited mobility keep their own pace.
 */
export function setGroupPace(members: Member[], pace: PacingId): Member[] {
  const cap = SHAPES[pace].paceCap;
  return members.map((member) => {
    if (pace === 'fast') {
      const fit = (member.ageBand === 'adult' || member.ageBand === 'teen') && member.mobility === 'full';
      return fit ? { ...member, pace: 'packed' as Pace } : member;
    }
    return PACE_ORDER.indexOf(member.pace) > PACE_ORDER.indexOf(cap) ? { ...member, pace: cap } : member;
  });
}

function groupFactor(members: Member[]): number {
  const has = (test: (member: Member) => boolean) => (members.some(test) ? 1 : 0);
  return 1 + 0.15 * has((m) => m.ageBand === 'senior') + 0.1 * has((m) => m.ageBand === 'child') + 0.15 * has((m) => m.mobility !== 'full');
}

export interface DayFacts {
  driveMinutes: number;
  visits: number;
  localMinutes: number;
}

/** Sights in a day, not counting meals. */
const countSights = (items: PlanDay['items']): number => items.filter((item) => item.kind === 'visit' && item.category !== 'food').length;

export function dayFacts(plan: MultiCityPlan): DayFacts[] {
  const days: DayFacts[] = [];
  for (const leg of plan.legs) {
    const arrival = leg.transfer;
    if (arrival) {
      const planned = arrival.plan?.days[0];
      days.push({
        driveMinutes: arrival.drive.minutes,
        visits: countSights(planned?.items ?? []),
        localMinutes: planned?.travelMinutes ?? 0,
      });
    }
    for (const day of leg.plan?.days ?? []) {
      days.push({ driveMinutes: 0, visits: countSights(day.items), localMinutes: day.travelMinutes });
    }
  }
  return days;
}

export function estimateFatigue(days: DayFacts[], members: Member[]): PacingOption['fatigue'] {
  const loads = days.map((day) => day.driveMinutes / 60 * LOAD.driveHour + day.visits * LOAD.visit + (day.localMinutes / 60) * LOAD.localTravelHour);
  const average = loads.reduce((sum, load) => sum + load, 0) / Math.max(1, loads.length);
  const score = Math.round(average * groupFactor(members) * 10) / 10;
  const level: FatigueLevel = score >= FATIGUE_LEVELS.highFrom ? 'High' : score >= FATIGUE_LEVELS.mediumFrom ? 'Medium' : 'Low';
  return { level, score, basis: 'estimated' };
}

export function estimateBudget(plan: MultiCityPlan, route: RouteBase[], people: number): PacingOption['budget'] {
  const nights = route.reduce((sum, base) => sum + base.nights, 0);
  const rooms = Math.ceil(people / COST_RATES.peoplePerRoom);
  const cars = Math.ceil(people / COST_RATES.peoplePerCar);
  const interKm = plan.legs.reduce((sum, leg) => sum + (leg.transfer?.drive.km ?? 0), 0);
  const ticketsPerPerson = plan.legs.reduce(
    (sum, leg) => sum + [...(leg.transfer?.plan?.days ?? []), ...(leg.plan?.days ?? [])].reduce((inner, day) => inner + day.ticketsInrPerPerson, 0),
    0,
  );
  const sightseeingDays = dayFacts(plan).filter((day) => day.visits > 0).length;

  const both = (compute: (side: 'low' | 'high') => number): [number, number] => [round50(compute('low')), round50(compute('high'))];

  const stay = both((side) => nights * rooms * COST_RATES.roomNightInr[side]);
  const food = both((side) => people * plan.days * COST_RATES.foodPerPersonDayInr[side]);
  const transport = both((side) => cars * (interKm * COST_RATES.carPerKmInr[side] + sightseeingDays * COST_RATES.localCarPerDayInr[side]));
  const tickets = both(() => ticketsPerPerson * people);

  return {
    lowInr: stay[0] + food[0] + transport[0] + tickets[0],
    highInr: stay[1] + food[1] + transport[1] + tickets[1],
    breakdown: { stay, food, transport, tickets },
    excludes: 'Travel to and from home, shopping, and any extras.',
    basis: 'estimated',
  };
}

/**
 * Plans the three options for a trip. `cityIds` is the traveller's cities in
 * the order they would like to visit them, and each option uses the first few
 * (all of them for Fast, at most). The trip's length and dates, travellers,
 * must-sees and exclusions come from `request`; Relaxed and Balanced also
 * shorten the day and slow the group's pace, never beyond what the request
 * and each person already allow.
 *
 * With `keepAll` (the family named its cities), every option visits all of them that fit the
 * trip's length, and the options differ only in pace, hours and nights; Raahgir never drops a
 * city the family asked for to make an option slower.
 */
export function planPacingOptions(request: TripRequest, cityIds: string[] = CLASSIC_CIRCUIT, depth: Depth = 'standard', options: { keepAll?: boolean } = {}): PacingOption[] {
  const known = cityIds.filter((id, index) => findCity(id) && cityIds.indexOf(id) === index);
  const built = (Object.keys(SHAPES) as PacingId[]).map((pace) => {
    const shape = SHAPES[pace];
    const route = evenRoute(known.slice(0, baseCount(request.days, known.length, options.keepAll ? 1 : shape.baseShare)), request.days);
    const dayStart = Math.max(request.dayStart, shape.dayStartNotBefore ? toMinutes(shape.dayStartNotBefore) : 0);
    const dayEnd = Math.min(request.dayEnd, shape.dayEndNotAfter ? toMinutes(shape.dayEndNotAfter) : 24 * 60);
    const members = setGroupPace(request.members, pace);
    const plan = planMultiCity(route, { ...request, members, dayStart, dayEnd }, depth);
    const facts = dayFacts(plan);
    const visits = facts.reduce((sum, day) => sum + day.visits, 0);
    const nights = route.map((base) => base.nights);
    return {
      pace,
      request: { ...request, members, dayStart, dayEnd },
      label: shape.label,
      route,
      bases: route.length,
      nightsPerBase: { min: Math.min(...nights), max: Math.max(...nights) },
      plan,
      visits,
      activitiesPerDay: Math.round((visits / Math.max(1, plan.days)) * 10) / 10,
      intercityMinutes: plan.roadMinutes,
      localTravelMinutes: facts.reduce((sum, day) => sum + day.localMinutes, 0),
      fatigue: estimateFatigue(facts, request.members),
      budget: estimateBudget(plan, route, request.members.length),
      bestFor: shape.bestFor,
      issues: [...checkRoute(route)],
    };
  });

  const most = Math.max(...built.map((option) => option.visits));
  const fewest = Math.min(...built.map((option) => option.visits));
  return built.map(({ visits, ...option }) => ({
    ...option,
    tradeOffs: describe(option, visits, most, fewest),
  }));
}

function describe(option: Omit<PacingOption, 'tradeOffs'>, visits: number, most: number, fewest: number): string[] {
  const lines = [
    option.bases === 1 ? 'One city, so no hotel changes.' : `${option.bases} cities, with ${option.bases - 1} hotel ${option.bases === 2 ? 'change' : 'changes'}.`,
    option.intercityMinutes === 0 ? 'No long drives between cities.' : `About ${driveText(option.intercityMinutes)} on the road between cities (estimated).`,
  ];
  if (visits === most && most > fewest) lines.push(`Fits about ${most - fewest} more sights than the slowest option, so days are fuller.`);
  else if (visits === fewest && most > fewest) lines.push(`Sees about ${most - fewest} fewer places than the fastest option, but leaves room to rest.`);
  else lines.push('A middle path between seeing more and resting more.');
  return lines;
}
