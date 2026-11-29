import { assessPlan } from './assess';
import { distanceKm } from './environment';
import { describeDay } from './explain';
import { SIDE_TRIP_RADIUS_KM, type DayEvaluation } from './groupDay';
import type { City, Depth, Place, TripRequest } from './model';
import type { MemberSummary, Plan } from './plan';
import { hashString, seededRandom } from './random';
import { simulateRobustness } from './robustness';
import { TripEvaluator, searchTrip, usedPlaces, type DayBase, type SearchProblem, type TripState } from './search';
import { interest } from './taste';
import { addDays, monthOf, weekdayOf } from './time';

/**
 * Plans a trip end to end:
 *   1. shortlist places the group could love,
 *   2. search day assignments, orders, rests and splits (ALNS),
 *   3. stress-test the chosen days against traffic (Monte Carlo),
 *   4. explain every decision.
 */

const SEARCH_ITERATIONS: Record<Depth, number> = { standard: 300, deep: 1500 };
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
  const { best, stats } = searchTrip(problem, SEARCH_ITERATIONS[depth], random);

  const evaluations = finalEvaluations(problem, best);
  const visited = new Set(evaluations.flatMap((evaluation) => evaluation.visitedPlaceIds));
  const tripWeekdays = days.map((day) => day.weekday);
  const samples = SIMULATIONS_PER_DAY[depth];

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
function finalEvaluations(problem: SearchProblem, best: TripState): DayEvaluation[] {
  const evaluator = new TripEvaluator(problem);
  const used = usedPlaces(best);
  return best.map((route, index) => {
    const evaluation = evaluator.evaluate(index, route, new Set(used));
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
    request.members.reduce((sum, member) => sum + interest(member.taste, place), 0) / Math.max(1, request.members.length);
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

