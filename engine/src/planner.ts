import { assessPlan } from './assess';
import { distanceKm, type Point } from './environment';
import { describeDay } from './explain';
import { SIDE_TRIP_RADIUS_KM, bestBranch, evaluateDay, type DayEvaluation } from './groupDay';
import type { City, Depth, Place, TripRequest } from './model';
import type { MemberSummary, Plan } from './plan';
import { hashString, seededRandom } from './random';
import { simulateRobustness } from './robustness';
import { isPlaceStop, type Stop } from './schedule';
import { TripEvaluator, searchTrip, usedPlaces, type DayBase, type SearchProblem, type TripState } from './search';
import { interest } from './taste';
import { addDays, monthOf, toMinutes, weekdayOf } from './time';

/**
 * Plans a trip end to end:
 *   1. shortlist places the group could love,
 *   2. search day assignments, orders, rests and splits (ALNS),
 *   3. stress-test the chosen days against traffic (Monte Carlo),
 *   4. explain every decision.
 */

const SEARCH_ITERATIONS: Record<Depth, number> = { standard: 300, deep: 1500 };

/**
 * A lighter search for previews: the three pacing options are compared on their overall shape, so
 * they can be planned with fewer search rounds and traffic simulations than the itinerary a family
 * keeps. Set only for the duration of `work` (planning is synchronous, one plan per worker).
 */
let effort: { iterations?: number; simulations?: number } = {};
export function withSearchEffort<T>(next: { iterations?: number; simulations?: number }, work: () => T): T {
  const previous = effort;
  effort = next;
  try {
    return work();
  } finally {
    effort = previous;
  }
}
const SIMULATIONS_PER_DAY: Record<Depth, number> = { standard: 1000, deep: 5000 };
/** Plans assume roads 15% slower than typical, leaving slack for real traffic. */
const PLANNING_DELAY = 1.15;
const SHORTLIST = { sights: 22, meals: 5 };

export function planTrip(city: City, request: TripRequest, depth: Depth): Plan {
  const places = new Map(city.places.map((place) => [place.id, place]));
  const trip = withMemberMustSee(request, places);
  const days = dayContexts(city, trip, places);
  const problem: SearchProblem = {
    days,
    candidateIds: shortlist(city, trip),
    mustSee: new Set(trip.mustSee),
    mustSeeWeight: new Map(trip.mustSee.map((id): [string, number] => [id, trip.members.filter((member) => member.mustSee?.includes(id)).length])),
  };

  const random = seededRandom(hashString(`${JSON.stringify(request)}:${depth}`));
  const { best: searched, stats } = searchTrip(problem, effort.iterations ?? SEARCH_ITERATIONS[depth], random);
  const best = untangleRoutes(problem, searched);

  const evaluations = finalEvaluations(problem, best);
  const visited = new Set(evaluations.flatMap((evaluation) => evaluation.visitedPlaceIds));
  const tripWeekdays = days.map((day) => day.weekday);
  const samples = effort.simulations ?? SIMULATIONS_PER_DAY[depth];

  const planDays = evaluations.map((evaluation, index) => {
    const day = days[index]!;
    const robustness = simulateRobustness(best[index]!, day, samples, random);
    return describeDay(evaluation, robustness, {
      city,
      places,
      members: request.members,
      date: addDays(request.startDate, index),
      month: day.month,
      dayStart: day.dayStart,
      tripWeekdays,
    });
  });

  return {
    cityId: city.id,
    startDate: request.startDate,
    depth,
    days: planDays,
    members: summarizeMembers(request, evaluations, places),
    mustSeeMissing: [...problem.mustSee].filter((id) => !visited.has(id)),
    search: { ...stats, simulations: samples * best.length },
    assessment: assessPlan(city, planDays, request.members),
  };
}

export class ReorderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReorderError';
  }
}

/** Stands for a rest at base in the `order` given to `reorderDay`. */
export const REST_STOP = '~rest';

/**
 * Re-plans one day of a finished plan in the order the traveller chose. Only the
 * order changes: `order` must hold exactly the stops the day already has (place
 * ids, and REST_STOP for each rest). Times, travel, tiredness checks, robustness
 * and each traveller's fit are worked out again, nothing else is added or dropped.
 * An order that would leave a stop closed or too late is refused, never trimmed.
 * `request` must be the one the plan was made from, with its city and base.
 */
export function reorderDay(city: City, request: TripRequest, plan: Plan, dayIndex: number, order: string[]): Plan {
  const original = plan.days[dayIndex];
  if (!original) throw new ReorderError('That day is not in the plan.');
  const idOf = (item: (typeof original.items)[number]) => (item.kind === 'rest' ? REST_STOP : item.placeId);
  const current = original.items.map(idOf);
  if (order.length !== current.length || [...order].sort().join('|') !== [...current].sort().join('|')) {
    throw new ReorderError('Reordering can only move the stops this day already has.');
  }

  const places = new Map(city.places.map((place) => [place.id, place]));
  const trip = withMemberMustSee({ ...request, startDate: plan.startDate, days: plan.days.length }, places);
  const days = dayContexts(city, trip, places).map((day, index) => ({ ...day, dayStart: toMinutes(plan.days[index]!.leaveAt) }));
  const toStop = (id: string): Stop => (id === REST_STOP ? { kind: 'rest' } : { kind: 'place', placeId: id });
  const routes = plan.days.map((day, index) => (index === dayIndex ? order : day.items.map(idOf)).map(toStop));

  const used = new Set(routes.flat().filter(isPlaceStop).map((stop) => stop.placeId));
  const evaluations = routes.map((route, index) => {
    const evaluation = evaluateDay(route, { ...days[index]!, usedPlaceIds: new Set(used) });
    evaluation.sideTripPlaceIds.forEach((id) => used.add(id));
    return evaluation;
  });

  const skipped = evaluations[dayIndex]!.schedule.stops.filter((scheduled) => scheduled.status !== 'ok' && scheduled.stop.kind === 'place');
  if (skipped.length > 0) {
    const names = skipped.map((scheduled) => places.get(scheduled.stop.kind === 'place' ? scheduled.stop.placeId : '')?.name ?? 'A stop');
    throw new ReorderError(`In that order ${names.join(' and ')} would be closed or too late. Try a different order.`);
  }

  const random = seededRandom(hashString(`${JSON.stringify(request)}:reorder:${dayIndex}:${order.join(',')}`));
  const day = days[dayIndex]!;
  const edited = describeDay(evaluations[dayIndex]!, simulateRobustness(routes[dayIndex]!, day, SIMULATIONS_PER_DAY.standard, random), {
    city,
    places,
    members: request.members,
    date: original.date,
    month: day.month,
    dayStart: day.dayStart,
    tripWeekdays: days.map((entry) => entry.weekday),
  });

  const planDays = plan.days.map((entry, index) => (index === dayIndex ? edited : entry));
  const visited = new Set(evaluations.flatMap((evaluation) => evaluation.visitedPlaceIds));
  return {
    ...plan,
    days: planDays,
    members: summarizeMembers(request, evaluations, places),
    mustSeeMissing: trip.mustSee.filter((id) => !visited.has(id)),
    assessment: assessPlan(city, planDays, request.members),
  };
}

/**
 * Every traveller carries their own must-see list: the group-wide list is
 * merged into each one, and the trip's overall must-sees are everybody's picks.
 */
function withMemberMustSee(request: TripRequest, places: Map<string, Place>): TripRequest {
  const known = (ids: string[] | undefined) => (ids ?? []).filter((id) => places.has(id));
  const everyone = known(request.mustSee);
  const members = request.members.map((member) => ({ ...member, mustSee: [...new Set([...everyone, ...known(member.mustSee)])] }));
  return { ...request, members, mustSee: [...new Set(members.flatMap((member) => member.mustSee))] };
}

/**
 * Evaluates the chosen days in order, so a place one subgroup sees on a side
 * trip is not offered again on a later day.
 */
/** Days with this many stops or fewer are tried in every order (720 at most). */
const EXHAUSTIVE_STOPS = 6;

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  return items.flatMap((item, at) => permutations([...items.slice(0, at), ...items.slice(at + 1)]).map((rest) => [item, ...rest]));
}

function shuffled<T>(items: T[], random: { next(): number }): T[] {
  const out = [...items];
  for (let at = out.length - 1; at > 0; at--) {
    const other = Math.floor(random.next() * (at + 1));
    [out[at], out[other]] = [out[other]!, out[at]!];
  }
  return out;
}

/** Always to the closest stop not yet visited, starting from the base. */
function nearestFirst(route: Stop[], base: Point, pointOf: (stop: Stop) => Point): Stop[] {
  const left = [...route];
  const out: Stop[] = [];
  let at = base;
  while (left.length > 0) {
    let pick = 0;
    for (let index = 1; index < left.length; index++) if (distanceKm(at, pointOf(left[index]!)) < distanceKm(at, pointOf(left[pick]!))) pick = index;
    const [stop] = left.splice(pick, 1);
    out.push(stop!);
    at = pointOf(stop!);
  }
  return out;
}

/** Local search: move one stop anywhere or reverse a stretch, keeping any change that scores higher. */
function climb(start: Stop[], score: (order: Stop[]) => number): [Stop[], number] {
  let best = start;
  let bestScore = score(start);
  let improved = true;
  for (let pass = 0; improved && pass < 30; pass++) {
    improved = false;
    for (let i = 0; i < best.length; i++) {
      for (let j = 0; j < best.length; j++) {
        if (i === j) continue;
        const moved = best.filter((_, at) => at !== i);
        moved.splice(j, 0, best[i]!);
        const candidates = [moved];
        if (j > i) candidates.push([...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)]);
        for (const order of candidates) {
          const value = score(order);
          if (value > bestScore + 1e-6) {
            best = order;
            bestScore = value;
            improved = true;
          }
        }
      }
    }
  }
  return [best, bestScore];
}

/** Road distance is worth this much of a day's score per km, so of two equally good orders the shorter wins. */
const ORDER_KM_WEIGHT = 3;

/**
 * Puts each day's stops in the best order. The search chooses which places go on which day and
 * inserts each one where it fits best at that moment, but it never re-sequences a whole day, so a
 * day could keep an order that sends the family from A to a far-off B and back to C beside A, with
 * breakfast at noon. Here every day is re-sequenced by local search: move one stop anywhere, or
 * reverse a stretch (2-opt), keep any change that scores the day higher (opening hours, heat,
 * crowds, meal times, rests and tiredness all counted by the day evaluator) with each km driven
 * counted against it, and repeat until nothing improves. Every place the day visited is kept.
 */
export function untangleRoutes(problem: SearchProblem, state: TripState): TripState {
  const evaluator = new TripEvaluator(problem);
  const used = usedPlaces(state);
  return state.map((route, dayIndex) => {
    if (route.length < 2) return route;
    const base = problem.days[dayIndex]!.base;
    const pointOf = (stop: Stop) => (isPlaceStop(stop) ? problem.days[dayIndex]!.places.get(stop.placeId) ?? base : base);
    const length = (order: Stop[]) => {
      let km = 0;
      let at = base;
      for (const stop of order) {
        const next = pointOf(stop);
        km += distanceKm(at, next);
        at = next;
      }
      return km + distanceKm(at, base);
    };
    const original = evaluator.evaluate(dayIndex, route, used);
    const keep = original.visitedPlaceIds;
    const score = (order: Stop[]) => {
      const evaluation = evaluator.evaluate(dayIndex, order, used);
      if (!keep.every((id) => evaluation.visitedPlaceIds.includes(id))) return -Infinity;
      return evaluation.welfare - ORDER_KM_WEIGHT * length(order);
    };
    // Short days are tried in every order; longer ones by local search from several starting orders.
    if (route.length <= EXHAUSTIVE_STOPS) {
      let best = route;
      let bestScore = score(route);
      for (const order of permutations(route)) {
        const value = score(order);
        if (value > bestScore + 1e-6) {
          best = order;
          bestScore = value;
        }
      }
      return best;
    }
    const random = seededRandom(hashString(route.map((stop) => (isPlaceStop(stop) ? stop.placeId : 'rest')).join(',')));
    const starts: Stop[][] = [route, nearestFirst(route, base, pointOf), [...route].reverse()];
    for (let extra = 0; extra < 4; extra++) starts.push(shuffled(route, random));
    let best = route;
    let bestScore = score(route);
    for (const start of starts) {
      const [order, value] = climb(start, score);
      if (value > bestScore + 1e-6) {
        best = order;
        bestScore = value;
      }
    }
    return best;
  });
}

function finalEvaluations(problem: SearchProblem, best: TripState): DayEvaluation[] {
  const evaluator = new TripEvaluator(problem);
  const used = usedPlaces(best);
  return best.map((route, index) => {
    const together = evaluator.evaluate(index, route, new Set(used));
    // Where part of the family is better off on a route of its own for a while, plan that too.
    const evaluation = bestBranch(route, { ...problem.days[index]!, usedPlaceIds: new Set(used) }, together);
    evaluation.sideTripPlaceIds.forEach((id) => used.add(id));
    return evaluation;
  });
}

function dayContexts(city: City, request: TripRequest, places: Map<string, Place>): DayBase[] {
  const nearby = new Map(
    city.places.map((place) => [
      place.id,
      city.places.filter((other) => other.id !== place.id && distanceKm(place, other) <= SIDE_TRIP_RADIUS_KM),
    ]),
  );

  return Array.from({ length: request.days }, (_, index) => {
    const date = addDays(request.startDate, index);
    return {
      city,
      places,
      base: request.base,
      weekday: weekdayOf(date),
      month: monthOf(date),
      dayStart: request.dayStart,
      dayEnd: request.dayEnd,
      delay: () => PLANNING_DELAY,
      members: request.members,
      nearby,
    };
  });
}

/** The places most worth searching over: best average interest, plus every must-see. */
function shortlist(city: City, request: TripRequest): string[] {
  const excluded = new Set(request.exclude);
  const appeal = (place: Place) =>
    request.members.reduce((sum, member) => sum + interest(member.taste, place), 0) / Math.max(1, request.members.length) + 0.5 * (place.popularity ?? 0);
  const ranked = city.places.filter((place) => !excluded.has(place.id)).sort((a, b) => appeal(b) - appeal(a));

  const sights = ranked.filter((place) => place.category !== 'food').slice(0, SHORTLIST.sights);
  const meals = ranked.filter((place) => place.category === 'food').slice(0, SHORTLIST.meals);
  return [...new Set([...sights, ...meals].map((place) => place.id).concat(request.mustSee))];
}

function summarizeMembers(request: TripRequest, evaluations: DayEvaluation[], places: Map<string, Place>): MemberSummary[] {
  return request.members.map((member) => {
    const days = evaluations.map((evaluation) => evaluation.members.find((day) => day.memberId === member.id)!);
    const slots = evaluations.flatMap((evaluation) =>
      evaluation.outcomes
        .filter((outcome) => outcome.scheduled.stop.kind === 'place')
        .map((outcome) => ({ outcome, score: outcome.utilities[member.id] ?? 0 })),
    );

    const total = days.reduce((sum, day) => sum + day.score, 0);
    const fit = Math.round(Math.min(100, Math.max(0, (total / (10 * Math.max(1, slots.length))) * 100)));
    const highlights = slots
      .filter(({ outcome }) => !outcome.split?.memberIds.includes(member.id))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map(({ outcome }) => places.get(outcome.scheduled.stop.kind === 'place' ? outcome.scheduled.stop.placeId : '')?.name ?? '');

    return {
      memberId: member.id,
      name: member.name,
      fit,
      lowestEnergyPercent: Math.round(Math.max(0, Math.min(...days.map((day) => day.lowestEnergyShare))) * 100),
      highlights,
    };
  });
}

