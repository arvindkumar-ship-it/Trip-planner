import { distanceKm } from './environment';
import { evaluateDay, type DayContext, type DayEvaluation } from './groupDay';
import type { Random } from './random';
import { isPlaceStop, type Stop } from './schedule';

/**
 * Adaptive Large Neighbourhood Search (Ropke & Pisinger, 2006) over the whole
 * trip: which places, on which day, in which order, and where to rest.
 *
 * Each iteration tears out part of the plan with one of several "destroy"
 * operators and rebuilds it with a "repair" operator. Operators that keep
 * finding better plans are chosen more often. Simulated annealing lets the
 * search accept a slightly worse plan early on, so it does not get stuck on
 * the first decent itinerary.
 */

export type TripState = Stop[][];

export type DayBase = Omit<DayContext, 'usedPlaceIds'>;

export interface SearchProblem {
  days: DayBase[];
  /** Places the search may use. */
  candidateIds: string[];
  mustSee: Set<string>;
  /** How many travellers insist on each must-see; defaults to the whole group. */
  mustSeeWeight?: Map<string, number>;
}

export interface SearchStats {
  iterations: number;
  dayEvaluations: number;
  improvements: number;
  initialObjective: number;
  bestObjective: number;
  elapsedMs: number;
}

export interface SearchResult {
  best: TripState;
  stats: SearchStats;
}

const SCORES = { newBest: 33, better: 9, accepted: 13 };
const REACTION = 0.2;
const SEGMENT = 50;
const POOL_SAMPLE = 6;
const MUST_SEE_WEIGHT = 25;
const CACHE_LIMIT = 200_000;

/** Cost of leaving a must-see out: one share per traveller who wants it. */
const mustSeeCost = (problem: SearchProblem, id: string) =>
  MUST_SEE_WEIGHT * (problem.mustSeeWeight?.get(id) ?? problem.days[0]?.members.length ?? 1);

export function searchTrip(problem: SearchProblem, iterations: number, random: Random): SearchResult {
  const started = Date.now();
  const evaluator = new TripEvaluator(problem);

  const destroyers: Destroyer[] = [randomRemoval, worstRemoval, relatedRemoval];
  const repairers: Repairer[] = [greedyRepair, regretRepair];
  const destroyWeights = destroyers.map(() => 1);
  const repairWeights = repairers.map(() => 1);
  const destroyScores = destroyers.map(() => ({ score: 0, uses: 0 }));
  const repairScores = repairers.map(() => ({ score: 0, uses: 0 }));

  const repairContext = { evaluator, random, mustSeeBonus: (id: string) => mustSeeCost(problem, id), mustSee: problem.mustSee, candidateIds: problem.candidateIds };
  let current = greedyRepair(problem.days.map(() => []), problem.candidateIds.map(placeStop), { ...repairContext, sampleSize: Infinity });
  let currentValue = evaluator.objective(current);
  let best = current;
  let bestValue = currentValue;
  const initialObjective = currentValue;

  let temperature = Math.max(1, (0.05 * Math.abs(currentValue)) / Math.LN2);
  const cooling = Math.pow(1 / 200, 1 / Math.max(1, iterations));
  let improvements = 0;

  for (let iteration = 1; iteration <= iterations; iteration++) {
    const d = roulette(destroyWeights, random);
    const r = roulette(repairWeights, random);
    const { state: destroyed, removed } = destroyers[d]!(current, random, evaluator);
    const candidate = repairers[r]!(destroyed, removed, { ...repairContext, sampleSize: POOL_SAMPLE });
    const value = evaluator.objective(candidate);

    let reward = 0;
    if (value > bestValue + 1e-9) {
      best = candidate;
      bestValue = value;
      improvements++;
      reward = SCORES.newBest;
    } else if (value > currentValue + 1e-9) {
      reward = SCORES.better;
    } else if (random.next() < Math.exp((value - currentValue) / temperature)) {
      reward = SCORES.accepted;
    }
    if (reward > 0) {
      current = candidate;
      currentValue = value;
    }

    destroyScores[d]!.score += reward;
    destroyScores[d]!.uses++;
    repairScores[r]!.score += reward;
    repairScores[r]!.uses++;
    if (iteration % SEGMENT === 0) {
      adapt(destroyWeights, destroyScores);
      adapt(repairWeights, repairScores);
    }
    temperature *= cooling;
  }

  return {
    best,
    stats: {
      iterations,
      dayEvaluations: evaluator.evaluations,
      improvements,
      initialObjective,
      bestObjective: bestValue,
      elapsedMs: Date.now() - started,
    },
  };
}

/** Scores trips and days, caching day results because the search revisits them constantly. */
export class TripEvaluator {
  evaluations = 0;
  private readonly cache = new Map<string, { welfare: number; visited: string[] }>();

  constructor(private readonly problem: SearchProblem) {}

  objective(state: TripState): number {
    const used = usedPlaces(state);
    let total = 0;
    const visited = new Set<string>();
    state.forEach((route, index) => {
      const day = this.cachedDay(index, route, used);
      total += day.welfare;
      day.visited.forEach((id) => visited.add(id));
    });
    const missing = [...this.problem.mustSee].filter((id) => !visited.has(id)).reduce((sum, id) => sum + mustSeeCost(this.problem, id), 0);
    return total - missing;
  }

  dayWelfare(dayIndex: number, route: Stop[], used: Set<string>): number {
    return this.cachedDay(dayIndex, route, used).welfare;
  }

  evaluate(dayIndex: number, route: Stop[], used: Set<string>): DayEvaluation {
    this.evaluations++;
    return evaluateDay(route, { ...this.problem.days[dayIndex]!, usedPlaceIds: used });
  }

  locationOf(stop: Stop) {
    const day = this.problem.days[0]!;
    return isPlaceStop(stop) ? day.places.get(stop.placeId)! : day.base;
  }

  /**
   * Cached by day and route only: the set of places used on other days changes
   * which side trips are available, a second-order effect the final pass in
   * the planner settles exactly.
   */
  private cachedDay(dayIndex: number, route: Stop[], used: Set<string>) {
    const key = `${dayIndex}:${route.map(stopKey).join(',')}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const evaluation = this.evaluate(dayIndex, route, used);
    const entry = { welfare: evaluation.welfare, visited: evaluation.visitedPlaceIds };
    if (this.cache.size > CACHE_LIMIT) this.cache.clear();
    this.cache.set(key, entry);
    return entry;
  }
}

// ---- destroy operators -------------------------------------------------------

type Destroyer = (state: TripState, random: Random, evaluator: TripEvaluator) => { state: TripState; removed: Stop[] };

function removalCount(state: TripState, random: Random): number {
  const size = state.reduce((sum, route) => sum + route.length, 0);
  return Math.min(size, 1 + random.int(Math.max(2, Math.ceil(size * 0.3))));
}

const randomRemoval: Destroyer = (state, random) => {
  const next = state.map((route) => [...route]);
  const removed: Stop[] = [];
  for (let n = removalCount(state, random); n > 0; n--) {
    const days = next.map((route, index) => index).filter((index) => next[index]!.length > 0);
    if (days.length === 0) break;
    const day = random.pick(days);
    removed.push(...next[day]!.splice(random.int(next[day]!.length), 1));
  }
  return { state: next, removed };
};

/** Removes the stops whose absence would help their day most (with some randomness). */
const worstRemoval: Destroyer = (state, random, evaluator) => {
  const next = state.map((route) => [...route]);
  const removed: Stop[] = [];

  for (let n = removalCount(state, random); n > 0; n--) {
    const used = usedPlaces(next);
    const costs = next.flatMap((route, day) => {
      const base = evaluator.dayWelfare(day, route, used);
      return route.map((_, index) => ({ day, index, gain: evaluator.dayWelfare(day, without(route, index), used) - base }));
    });
    if (costs.length === 0) break;
    costs.sort((a, b) => b.gain - a.gain);
    const chosen = costs[Math.floor(Math.pow(random.next(), 3) * costs.length)]!;
    removed.push(...next[chosen.day]!.splice(chosen.index, 1));
  }
  return { state: next, removed };
};

/** Removes a stop and its geographic neighbours, so a whole area can be re-planned together. */
const relatedRemoval: Destroyer = (state, random, evaluator) => {
  const all = state.flatMap((route, day) => route.map((stop, index) => ({ day, index, stop })));
  if (all.length === 0) return { state, removed: [] };

  const seed = random.pick(all);
  const origin = evaluator.locationOf(seed.stop);
  const chosen = all
    .map((entry) => ({ ...entry, distance: distanceKm(origin, evaluator.locationOf(entry.stop)) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, removalCount(state, random));

  const drop = new Set(chosen.map(({ day, index }) => `${day}:${index}`));
  return {
    state: state.map((route, day) => route.filter((_, index) => !drop.has(`${day}:${index}`))),
    removed: chosen.map(({ stop }) => stop),
  };
};

// ---- repair operators --------------------------------------------------------

interface RepairContext {
  evaluator: TripEvaluator;
  random: Random;
  mustSeeBonus: (id: string) => number;
  mustSee: Set<string>;
  candidateIds: string[];
  sampleSize: number;
}

type Repairer = (state: TripState, removed: Stop[], context: RepairContext) => TripState;

interface Insertion {
  stop: Stop;
  day: number;
  index: number;
  delta: number;
}

/** Repeatedly makes the single most valuable insertion until none helps. */
const greedyRepair: Repairer = (state, removed, context) =>
  repairWith(state, removed, context, (options) => options.reduce((best, option) => (option.best.delta > best.best.delta ? option : best)).best);

/** Inserts first the stop that would lose most if it missed its best day (regret-2). */
const regretRepair: Repairer = (state, removed, context) =>
  repairWith(state, removed, context, (options) =>
    options.reduce((best, option) => (regret(option) > regret(best) ? option : best)).best,
  );

const regret = (option: { best: Insertion; secondDelta: number }) => option.best.delta - option.secondDelta;

function repairWith(
  state: TripState,
  removed: Stop[],
  context: RepairContext,
  choose: (options: Array<{ best: Insertion; secondDelta: number }>) => Insertion,
): TripState {
  const next = state.map((route) => [...route]);
  const pending = [...removed, ...samplePool(next, context), ...restStops(next)];

  for (;;) {
    const used = usedPlaces(next);
    const options = uniqueStops(pending)
      .filter((stop) => !isPlaceStop(stop) || !used.has(stop.placeId))
      .map((stop) => bestInsertions(next, stop, used, context))
      .filter((option): option is { best: Insertion; secondDelta: number } => option !== undefined && option.best.delta > 0);
    if (options.length === 0) return next;

    const insertion = choose(options);
    next[insertion.day]!.splice(insertion.index, 0, insertion.stop);
  }
}

function bestInsertions(state: TripState, stop: Stop, used: Set<string>, context: RepairContext) {
  const { evaluator } = context;
  const bonus = isPlaceStop(stop) && context.mustSee.has(stop.placeId) ? context.mustSeeBonus(stop.placeId) : 0;
  const withStop = isPlaceStop(stop) ? new Set([...used, stop.placeId]) : used;
  const perDay: Insertion[] = [];

  state.forEach((route, day) => {
    if (stop.kind === 'rest' && route.some((s) => s.kind === 'rest')) return;
    const base = evaluator.dayWelfare(day, route, used);
    let dayBest: Insertion | undefined;
    for (let index = 0; index <= route.length; index++) {
      const delta = evaluator.dayWelfare(day, inserted(route, index, stop), withStop) - base + bonus;
      if (!dayBest || delta > dayBest.delta) dayBest = { stop, day, index, delta };
    }
    if (dayBest) perDay.push(dayBest);
  });

  if (perDay.length === 0) return undefined;
  perDay.sort((a, b) => b.delta - a.delta);
  return { best: perDay[0]!, secondDelta: perDay[1]?.delta ?? 0 };
}

function samplePool(state: TripState, context: RepairContext): Stop[] {
  const used = usedPlaces(state);
  const unused = context.candidateIds.filter((id) => !used.has(id));
  if (unused.length <= context.sampleSize) return unused.map(placeStop);

  const sample = new Set<string>();
  while (sample.size < context.sampleSize) sample.add(context.random.pick(unused));
  return [...sample].map(placeStop);
}

function restStops(state: TripState): Stop[] {
  return state.some((route) => !route.some((stop) => stop.kind === 'rest')) ? [{ kind: 'rest' }] : [];
}

// ---- helpers -----------------------------------------------------------------

function adapt(weights: number[], scores: Array<{ score: number; uses: number }>): void {
  scores.forEach((entry, i) => {
    if (entry.uses > 0) weights[i] = (1 - REACTION) * weights[i]! + (REACTION * entry.score) / entry.uses;
    weights[i] = Math.max(weights[i]!, 0.1);
    entry.score = 0;
    entry.uses = 0;
  });
}

function roulette(weights: number[], random: Random): number {
  let threshold = random.next() * weights.reduce((sum, weight) => sum + weight, 0);
  for (let i = 0; i < weights.length; i++) {
    threshold -= weights[i]!;
    if (threshold <= 0) return i;
  }
  return weights.length - 1;
}

export function usedPlaces(state: TripState): Set<string> {
  return new Set(state.flat().filter(isPlaceStop).map((stop) => stop.placeId));
}

function uniqueStops(stops: Stop[]): Stop[] {
  return [...new Map(stops.map((stop) => [stopKey(stop), stop])).values()];
}

const placeStop = (placeId: string): Stop => ({ kind: 'place', placeId });
const stopKey = (stop: Stop) => (isPlaceStop(stop) ? stop.placeId : '~rest');
const without = <T>(items: T[], index: number) => [...items.slice(0, index), ...items.slice(index + 1)];
const inserted = <T>(items: T[], index: number, item: T) => [...items.slice(0, index), item, ...items.slice(index)];
