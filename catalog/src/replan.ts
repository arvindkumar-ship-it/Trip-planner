import { toMinutes, type Depth, type TripRequest } from '@raahgir/engine';
import { driveText } from './intercity';
import { dayFacts, estimateBudget, estimateFatigue, setGroupPace, type FatigueLevel, type PacingOption } from './options';
import { checkRoute, evenRoute, planMultiCity, tripDays, type MultiCityPlan, type RouteBase } from './route';
import { findCity } from './index';

/**
 * Replanning, always at the traveller's request and never on its own.
 *
 *   requestReplan  builds 2 to 3 alternatives and shows what each would change;
 *                  it does not touch the saved itinerary.
 *   approveReplan  is the only way an alternative becomes part of the trip,
 *                  and it adds a new version instead of overwriting one.
 *   rejectReplan   drops a proposal; the itinerary stays exactly as it was.
 *
 * Every figure is an estimate (see `options.ts`).
 */

export interface ItineraryVersion {
  version: number;
  /** Supplied by the caller, so a version records when the traveller approved it. */
  createdAt: string;
  note: string;
  source: 'initial' | 'replan' | 'restore' | 'edit';
  route: RouteBase[];
  /** The request this version was planned from, including the pace and day hours it was planned with. */
  request: TripRequest;
  /** Later departures on driving days, by date, in minutes after midnight. */
  leaveAt: Record<string, number>;
  plan: MultiCityPlan;
  summary: PlanSummary;
}

/** Versions, oldest first. The last one is the current itinerary. */
export interface ItineraryHistory {
  versions: ItineraryVersion[];
}

export interface PlanSummary {
  cities: string[];
  /** Sights only, not meals. */
  stops: Array<{ id: string; name: string }>;
  travelMinutes: number;
  fatigue: { level: FatigueLevel; score: number };
  budgetInr: { low: number; high: number };
}

export type ReplanChange =
  | { kind: 'too-packed' }
  | { kind: 'late-start'; date: string; delayMinutes: number }
  | { kind: 'skip-city'; cityId: string };

export interface ReplanImpact {
  travelMinutes: { before: number; after: number };
  fatigue: { before: FatigueLevel; after: FatigueLevel };
  budgetInr: { low: { before: number; after: number }; high: { before: number; after: number } };
  removedStops: string[];
  addedStops: string[];
  removedCities: string[];
  addedCities: string[];
  /** The impact in plain words, ready to show. */
  lines: string[];
}

export interface ReplanAlternative {
  id: string;
  title: string;
  why: string;
  impact: ReplanImpact;
  /** What approving this alternative would add to the history. */
  version: Omit<ItineraryVersion, 'version' | 'createdAt' | 'source'>;
}

export interface ReplanProposal {
  /** The version this proposal was made against. */
  baseVersion: number;
  change: ReplanChange;
  status: 'pending' | 'rejected' | 'approved';
  alternatives: ReplanAlternative[];
}

export class ReplanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReplanError';
  }
}

const inr = (value: number): string => `₹${Math.round(value).toLocaleString('en-IN')}`;
const cityName = (id: string): string => findCity(id)?.name ?? id;

export function summarizePlan(plan: MultiCityPlan, route: RouteBase[], request: TripRequest): PlanSummary {
  const facts = dayFacts(plan);
  const stops = new Map<string, string>();
  for (const leg of plan.legs) {
    for (const day of [...(leg.transfer?.plan?.days ?? []), ...(leg.plan?.days ?? [])]) {
      for (const item of day.items) if (item.kind === 'visit' && item.category !== 'food') stops.set(item.placeId, item.name);
    }
  }
  const fatigue = estimateFatigue(facts, request.members);
  const budget = estimateBudget(plan, route, request.members.length);
  return {
    cities: route.map((base) => base.cityId),
    stops: [...stops].map(([id, name]) => ({ id, name })),
    travelMinutes: plan.roadMinutes + facts.reduce((sum, day) => sum + day.localMinutes, 0),
    fatigue: { level: fatigue.level, score: fatigue.score },
    budgetInr: { low: budget.lowInr, high: budget.highInr },
  };
}

/** Version 1 of a trip, from the pacing option the traveller chose. */
export function startHistory(option: PacingOption, createdAt: string): ItineraryHistory {
  return {
    versions: [
      {
        version: 1,
        createdAt,
        note: `${option.label} plan`,
        source: 'initial',
        route: option.route,
        request: option.request,
        leaveAt: {},
        plan: option.plan,
        summary: summarizePlan(option.plan, option.route, option.request),
      },
    ],
  };
}

export const currentVersion = (history: ItineraryHistory): ItineraryVersion => history.versions[history.versions.length - 1]!;

type Candidate = { title: string; why: string; route: RouteBase[]; request: TripRequest; leaveAt: Record<string, number> };

const signature = (candidate: Pick<Candidate, 'route' | 'request' | 'leaveAt'>): string =>
  JSON.stringify([candidate.route, candidate.request.members.map((member) => member.pace), candidate.request.dayStart, candidate.request.dayEnd, candidate.leaveAt]);

function without(route: RouteBase[], cityId: string, days: number): RouteBase[] {
  return evenRoute(route.filter((base) => base.cityId !== cityId).map((base) => base.cityId), days);
}

function slower(request: TripRequest, pace: 'relaxed' | 'balanced', start: string, end: string): TripRequest {
  return {
    ...request,
    members: setGroupPace(request.members, pace),
    dayStart: Math.max(request.dayStart, toMinutes(start)),
    dayEnd: Math.min(request.dayEnd, toMinutes(end)),
  };
}

function candidatesFor(current: ItineraryVersion, change: ReplanChange): Candidate[] {
  const { route, request, leaveAt } = current;
  const days = tripDays(route);
  const keep = { route, leaveAt };

  if (change.kind === 'too-packed') {
    const list: Candidate[] = [
      { title: 'Slower days', why: 'Everyone plans at a relaxed pace, with a later start and an earlier finish.', ...keep, request: slower(request, 'relaxed', '09:30', '18:30') },
      { title: 'Later starts', why: 'Same cities and pace, but days start at 10:00 and end earlier.', ...keep, request: slower(request, 'balanced', '10:00', '19:30') },
    ];
    if (route.length >= 2) {
      const last = route[route.length - 1]!.cityId;
      list.push({ title: `Skip ${cityName(last)}`, why: `One city fewer, so the other stays are longer and there is less driving.`, route: without(route, last, days), request, leaveAt: {} });
    }
    return list;
  }

  if (change.kind === 'late-start') {
    const index = current.plan.legs.findIndex((leg) => leg.transfer?.date === change.date);
    if (index < 1) throw new ReplanError('A later start can be planned for a day you drive to the next city. Pick that day.');
    if (!(change.delayMinutes >= 30 && change.delayMinutes <= 360)) throw new ReplanError('Choose a delay between 30 minutes and 6 hours.');
    const destination = route[index]!.cityId;
    const earlier = Object.fromEntries(Object.entries(leaveAt).filter(([date]) => date < change.date));
    const shifted = route.map((base, position) => (position === index - 1 ? { ...base, nights: base.nights + 1 } : position === index ? { ...base, nights: base.nights - 1 } : base));
    const sameDate = Object.fromEntries(Object.entries(leaveAt).filter(([date]) => date !== change.date));
    return [
      {
        title: 'Leave later',
        why: `Same plan, leaving ${driveText(change.delayMinutes)} later. The first day in ${cityName(destination)} may have less time for sightseeing.`,
        route,
        request,
        leaveAt: { ...leaveAt, [change.date]: (leaveAt[change.date] ?? request.dayStart) + change.delayMinutes },
      },
      { title: 'Drive the next day', why: `Stay one more night in ${cityName(route[index - 1]!.cityId)} and make the drive a day later.`, route: shifted, request, leaveAt: sameDate },
      { title: `Skip ${cityName(destination)}`, why: `Drop ${cityName(destination)} and spread its nights over the other cities.`, route: without(route, destination, days), request, leaveAt: earlier },
    ];
  }

  if (!route.some((base) => base.cityId === change.cityId)) throw new ReplanError(`${cityName(change.cityId)} is not in this trip.`);
  if (route.length < 2) throw new ReplanError('This trip has only one city, so there is nothing to swap its days to. Add another city or keep the plan.');
  const position = route.findIndex((base) => base.cityId === change.cityId);
  const lost = route[position]!.nights;
  const neighbour = position > 0 ? position - 1 : 1;
  const extended = route.filter((_, at) => at !== position).map((base) => (base === route[neighbour] ? { ...base, nights: base.nights + lost } : base));
  const rest = without(route, change.cityId, days);
  return [
    { title: 'Share its nights', why: `Drop ${cityName(change.cityId)} and spread its nights evenly over the other cities.`, route: rest, request, leaveAt: {} },
    { title: `Stay longer in ${cityName(route[neighbour]!.cityId)}`, why: `Drop ${cityName(change.cityId)} and give all its nights to ${cityName(route[neighbour]!.cityId)}.`, route: extended, request, leaveAt: {} },
    { title: 'Skip it and slow down', why: `Drop ${cityName(change.cityId)}, spread its nights, and plan slower days.`, route: rest, request: slower(request, 'relaxed', '09:30', '18:30'), leaveAt: {} },
  ];
}

export function impactOf(before: PlanSummary, after: PlanSummary): ReplanImpact {
  const afterStops = new Set(after.stops.map((stop) => stop.id));
  const beforeStops = new Set(before.stops.map((stop) => stop.id));
  const removedStops = before.stops.filter((stop) => !afterStops.has(stop.id)).map((stop) => stop.name);
  const addedStops = after.stops.filter((stop) => !beforeStops.has(stop.id)).map((stop) => stop.name);
  const removedCities = before.cities.filter((id) => !after.cities.includes(id)).map(cityName);
  const addedCities = after.cities.filter((id) => !before.cities.includes(id)).map(cityName);

  const travel = after.travelMinutes - before.travelMinutes;
  const lowShift = after.budgetInr.low - before.budgetInr.low;
  const highShift = after.budgetInr.high - before.budgetInr.high;
  const list = (names: string[]): string => (names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`);

  const lines: string[] = [];
  lines.push(Math.abs(travel) < 15 ? 'Travel time stays about the same (estimated).' : `${driveText(Math.round(Math.abs(travel) / 5) * 5)} ${travel < 0 ? 'less' : 'more'} travel time in total (estimated).`);
  lines.push(
    before.fatigue.level === after.fatigue.level
      ? `Tiredness stays ${after.fatigue.level} (estimated).`
      : `Tiredness goes from ${before.fatigue.level} to ${after.fatigue.level} (estimated).`,
  );
  if (Math.abs(lowShift) < 500 && Math.abs(highShift) < 500) lines.push('Cost stays about the same (estimated).');
  else {
    const [low, high] = [Math.abs(lowShift), Math.abs(highShift)].sort((a, b) => a - b) as [number, number];
    const amount = high - low < 100 ? `About ${inr(high)}` : low < 500 ? `Up to ${inr(high)}` : `About ${inr(low)} to ${inr(high)}`;
    lines.push(`${amount} ${(lowShift + highShift) / 2 < 0 ? 'less' : 'more'} (estimated).`);
  }
  if (removedCities.length > 0) lines.push(`Removes ${removedCities.join(', ')} from the trip.`);
  if (addedCities.length > 0) lines.push(`Adds ${addedCities.join(', ')} to the trip.`);
  if (removedStops.length > 0) lines.push(`Removes ${removedStops.length} ${removedStops.length === 1 ? 'stop' : 'stops'}: ${list(removedStops)}.`);
  if (addedStops.length > 0) lines.push(`Adds ${addedStops.length} ${addedStops.length === 1 ? 'stop' : 'stops'}: ${list(addedStops)}.`);
  if (removedStops.length === 0 && addedStops.length === 0) lines.push('No stops added or removed.');

  return {
    travelMinutes: { before: before.travelMinutes, after: after.travelMinutes },
    fatigue: { before: before.fatigue.level, after: after.fatigue.level },
    budgetInr: { low: { before: before.budgetInr.low, after: after.budgetInr.low }, high: { before: before.budgetInr.high, after: after.budgetInr.high } },
    removedStops,
    addedStops,
    removedCities,
    addedCities,
    lines,
  };
}

/**
 * Builds the alternatives for a change the traveller asked for. Call it only
 * from an explicit request. It reads the current version and returns a
 * proposal; the history is not changed.
 */
export function requestReplan(history: ItineraryHistory, change: ReplanChange, depth: Depth = 'standard'): ReplanProposal {
  const current = currentVersion(history);
  const seen = new Set([signature(current)]);
  const alternatives: ReplanAlternative[] = [];

  for (const candidate of candidatesFor(current, change)) {
    if (seen.has(signature(candidate))) continue;
    if (checkRoute(candidate.route).some((issue) => issue.severity === 'block')) continue;
    seen.add(signature(candidate));
    const plan = planMultiCity(candidate.route, candidate.request, depth, { leaveAt: candidate.leaveAt });
    const summary = summarizePlan(plan, candidate.route, candidate.request);
    alternatives.push({
      id: String.fromCharCode(97 + alternatives.length),
      title: candidate.title,
      why: candidate.why,
      impact: impactOf(current.summary, summary),
      version: { note: candidate.title, route: candidate.route, request: candidate.request, leaveAt: candidate.leaveAt, plan, summary },
    });
  }

  if (alternatives.length === 0) throw new ReplanError('This plan is already as light as Raahgir can make it, and no other change fits the trip rules. Keep it as it is, or change the dates or cities.');
  return { baseVersion: current.version, change, status: 'pending', alternatives };
}

/** The only way a replan changes the trip: adds the chosen alternative as a new version. Earlier versions are kept as they were. */
export function approveReplan(history: ItineraryHistory, proposal: ReplanProposal, alternativeId: string, createdAt: string): ItineraryHistory {
  const current = currentVersion(history);
  if (proposal.status !== 'pending') throw new ReplanError('This proposal has already been answered.');
  if (proposal.baseVersion !== current.version) throw new ReplanError('The itinerary changed after this proposal was made. Ask for a new replan.');
  const chosen = proposal.alternatives.find((alternative) => alternative.id === alternativeId);
  if (!chosen) throw new ReplanError('That alternative is not part of this proposal.');
  return { versions: [...history.versions, { ...chosen.version, version: current.version + 1, createdAt, source: 'replan' }] };
}

export function rejectReplan(proposal: ReplanProposal): ReplanProposal {
  return { ...proposal, status: 'rejected' };
}

/** Brings an older version back as a new version, at the traveller's request. */
export function restoreVersion(history: ItineraryHistory, version: number, createdAt: string): ItineraryHistory {
  const old = history.versions.find((entry) => entry.version === version);
  if (!old) throw new ReplanError(`There is no version ${version}.`);
  const latest = currentVersion(history).version;
  return { versions: [...history.versions, { ...old, version: latest + 1, createdAt, source: 'restore', note: `Restored version ${version}` }] };
}
