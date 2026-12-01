import { crowdAt, temperatureC, travelMinutes } from './environment';
import { interest } from './taste';
import {
  COMFORTABLE_STOPS,
  MEAL_GAP_MINUTES,
  MEAL_WINDOW,
  NEARBY_REST_UTILITY,
  RUSHED_PENALTY_PER_STOP,
  canAccess,
  energyAfterRest,
  energyAfterTravel,
  energyAfterVisit,
  energyCapacity,
  visitUtility,
  type VisitConditions,
} from './experience';
import type { Member, Place } from './model';
import { simulateDay, type DaySchedule, type ScheduleContext, type ScheduledStop, type Stop } from './schedule';

/**
 * Judges one day for the whole group, and decides where the group should
 * briefly split: while the group visits a place, a few members rest at a café
 * nearby or see another place close by, and everyone regroups at the exit.
 *
 * Family rules for splits:
 *  - only a minority leaves (if most would rather not go, the stop is wrong);
 *  - a child is never without an able-bodied adult, on either side;
 *  - children, teenagers and anyone with limited mobility never go off alone;
 *  - the side trip must fit, travel included, inside the group's visit.
 */

/** A split must beat staying together by this much per person (coordination, phone calls). */
const SPLIT_COST = 1.5;
const MAX_CHOSEN_SPLITS_PER_DAY = 2;
export const SIDE_TRIP_RADIUS_KM = 1;
const LUNCH_MISSED_PENALTY = 6;
const SKIPPED_STOP_PENALTY = 4;
const OVERTIME_PENALTY_PER_MIN = 0.2;
const EXHAUSTION_PENALTY_PER_UNIT = 0.6;
/** Splitting is not worth organising for a short stop or a meal. */
const MIN_SPLIT_MINUTES = 40;
const TIRED_SHARE = 0.35;
/**
 * Energy saved now is worth something later in the day, but only to someone
 * who would otherwise run low: utility per unit saved, scaled by how far
 * below LOW_ENERGY_SHARE the person would end up after the main visit.
 */
const SAVED_ENERGY_VALUE = 0.15;
const LOW_ENERGY_SHARE = 0.6;
/** Fairness weight: welfare = total + FAIRNESS × n × worst member's score. */
const FAIRNESS = 0.5;

export type Alternative = { kind: 'rest-nearby' } | { kind: 'place'; placeId: string; minutes: number };

export type SplitReason = 'access' | 'effort' | 'heat' | 'tired' | 'interest';

export interface Split {
  memberIds: string[];
  alternative: Alternative;
  reason: SplitReason;
}

export interface VisitOutcome {
  scheduled: ScheduledStop;
  temperatureC: number;
  crowd: number;
  utilities: Record<string, number>;
  split?: Split;
}

export interface MemberDay {
  memberId: string;
  score: number;
  lowestEnergyShare: number;
  missedLunch: boolean;
}

/** One place on a subgroup's own route, with its times. */
export interface BranchStop {
  placeId: string;
  /** Minutes by cab to get here. */
  travelIn: number;
  arrive: number;
  start: number;
  end: number;
}

/**
 * Part of the family takes its own route for a while: after the stop at `leaveIndex` they go by cab
 * to places of their own, while the others carry on with the day's route, and everyone meets again
 * at the stop at `rejoinIndex`. Indexes point into the day's schedule.
 */
export interface Branch {
  memberIds: string[];
  leaveIndex: number;
  rejoinIndex: number;
  stops: BranchStop[];
  /** When the subgroup reaches the meeting stop. */
  arriveAtRejoin: number;
  /** Minutes by cab from the last own place to the meeting stop. */
  travelToRejoin: number;
}

export interface DayEvaluation {
  schedule: DaySchedule;
  outcomes: VisitOutcome[];
  members: MemberDay[];
  welfare: number;
  /** Places the whole group actually visits (skipped stops excluded). */
  visitedPlaceIds: string[];
  /** Places a subgroup visits during a split. */
  sideTripPlaceIds: string[];
  /** A subgroup's own route for part of the day, when one makes the day better. */
  branch?: Branch;
}

export interface DayContext extends ScheduleContext {
  month: number;
  dayEnd: number;
  members: Member[];
  /** Candidate side-trip places near each place. */
  nearby: Map<string, Place[]>;
  /** Places already used elsewhere in the trip, so a subgroup does not duplicate them. */
  usedPlaceIds: Set<string>;
}

interface MemberState {
  energy: number;
  lowestShare: number;
  score: number;
  stops: number;
  lastMealEnd: number;
  hadLunch: boolean;
}

type SlotConditions = Omit<VisitConditions, 'energy' | 'recentlyAte'>;

export function evaluateDay(route: Stop[], context: DayContext, branch?: Branch): DayEvaluation {
  const schedule = simulateDay(route, context);
  const { members } = context;
  const onBranch = (member: Member) => Boolean(branch?.memberIds.includes(member.id));
  const state = new Map<string, MemberState>(
    members.map((member) => [
      member.id,
      { energy: energyCapacity(member), lowestShare: 1, score: 0, stops: 0, lastMealEnd: -Infinity, hadLunch: false },
    ]),
  );
  const outcomes: VisitOutcome[] = [];
  const sideTrips = new Set<string>();
  let chosenSplits = 0;

  for (const [index, scheduled] of schedule.stops.entries()) {
    if (scheduled.status !== 'ok') continue;
    // Members on their own route skip the stops in between, and reach the meeting stop by cab.
    const away = (member: Member) => Boolean(branch) && onBranch(member) && index > branch!.leaveIndex && index < branch!.rejoinIndex;
    const present = members.filter((member) => !away(member));
    for (const member of present) {
      if (branch && onBranch(member) && index === branch.rejoinIndex) continue;
      const s = state.get(member.id)!;
      s.energy = energyAfterTravel(s.energy, scheduled.travelIn);
    }

    const minutes = scheduled.end - scheduled.start;
    const temperature = temperatureC(context.city, context.month, scheduled.start + minutes / 2);
    const inMealWindow = scheduled.start >= MEAL_WINDOW.from && scheduled.start <= MEAL_WINDOW.to;

    if (scheduled.stop.kind === 'rest') {
      for (const member of present) {
        const s = state.get(member.id)!;
        s.energy = energyAfterRest(member, s.energy, minutes);
      }
      outcomes.push({ scheduled, temperatureC: temperature, crowd: 0, utilities: Object.fromEntries(present.map((m) => [m.id, 0])) });
      continue;
    }

    const place = context.places.get(scheduled.stop.placeId)!;
    const slot: SlotConditions = { minutes, temperatureC: temperature, crowd: crowdAt(place, scheduled.start), inMealWindow };
    // A subgroup that reaches the meeting stop late sees less of it.
    const lateBy = (member: Member) => (branch && onBranch(member) && index === branch.rejoinIndex ? Math.max(0, branch.arriveAtRejoin - scheduled.start) : 0);
    const conditionsFor = (member: Member, crowd = slot.crowd, slotMinutes = minutes - lateBy(member)): VisitConditions => {
      const s = state.get(member.id)!;
      return { ...slot, crowd, minutes: slotMinutes, energy: s.energy, recentlyAte: scheduled.start - s.lastMealEnd < MEAL_GAP_MINUTES };
    };
    const mainUtility = (member: Member) => visitUtility(member, place, conditionsFor(member));
    const sideUtility = (member: Member, alternative: Alternative) => {
      if (alternative.kind === 'rest-nearby') return NEARBY_REST_UTILITY;
      const other = context.places.get(alternative.placeId)!;
      return visitUtility(member, other, conditionsFor(member, crowdAt(other, scheduled.start), alternative.minutes));
    };

    const energyShare = (member: Member) => state.get(member.id)!.energy / energyCapacity(member);
    const energyAfter = (member: Member, alternative?: Alternative) => {
      const current = state.get(member.id)!.energy;
      if (!alternative) return energyAfterVisit(member, place, minutes, temperature, current);
      if (alternative.kind === 'rest-nearby') return energyAfterRest(member, current, minutes);
      return energyAfterVisit(member, context.places.get(alternative.placeId)!, minutes, temperature, current);
    };
    const splitGain = (member: Member, alternative: Alternative) =>
      sideUtility(member, alternative) - mainUtility(member) + savedEnergyValue(member, energyAfter(member), energyAfter(member, alternative));
    const branchHere = Boolean(branch) && index >= branch!.leaveIndex && index <= branch!.rejoinIndex;
    const split = branchHere ? undefined : chooseSplit(place, scheduled, { ...context, members: present }, splitGain, energyShare, chosenSplits < MAX_CHOSEN_SPLITS_PER_DAY);
    if (split && split.reason !== 'access') chosenSplits++;
    if (split?.alternative.kind === 'place') sideTrips.add(split.alternative.placeId);

    const utilities: Record<string, number> = {};
    for (const member of present) {
      const s = state.get(member.id)!;
      const alternative = split?.memberIds.includes(member.id) ? split.alternative : undefined;
      const utility = alternative ? sideUtility(member, alternative) : mainUtility(member);

      if (!alternative) {
        s.energy = energyAfterVisit(member, place, minutes, temperature, s.energy);
        s.stops++;
        if (place.meal) ate(s, scheduled.end, inMealWindow);
      } else if (alternative.kind === 'rest-nearby') {
        s.energy = energyAfterRest(member, s.energy, minutes);
        if (inMealWindow && scheduled.start - s.lastMealEnd >= MEAL_GAP_MINUTES) ate(s, scheduled.end, true);
      } else {
        const other = context.places.get(alternative.placeId)!;
        s.energy = energyAfterVisit(member, other, minutes, temperature, s.energy);
        s.stops++;
      }

      utilities[member.id] = utility;
      s.score += utility;
      s.lowestShare = Math.min(s.lowestShare, s.energy / energyCapacity(member));
    }

    outcomes.push({ scheduled, temperatureC: temperature, crowd: slot.crowd, utilities, split });

    // Leaving after this stop: the subgroup's own places, counted for them alone.
    if (branch && index === branch.leaveIndex) {
      for (const member of members.filter(onBranch)) {
        const s = state.get(member.id)!;
        for (const own of branch.stops) {
          const other = context.places.get(own.placeId)!;
          s.energy = energyAfterTravel(s.energy, own.travelIn);
          const ownMinutes = own.end - own.start;
          const ownTemperature = temperatureC(context.city, context.month, own.start + ownMinutes / 2);
          const ownMeal = own.start >= MEAL_WINDOW.from && own.start <= MEAL_WINDOW.to;
          const utility = visitUtility(member, other, {
            minutes: ownMinutes,
            temperatureC: ownTemperature,
            crowd: crowdAt(other, own.start),
            inMealWindow: ownMeal,
            energy: s.energy,
            recentlyAte: own.start - s.lastMealEnd < MEAL_GAP_MINUTES,
          });
          s.score += utility;
          s.energy = energyAfterVisit(member, other, ownMinutes, ownTemperature, s.energy);
          s.stops++;
          if (other.meal) ate(s, own.end, ownMeal);
          s.lowestShare = Math.min(s.lowestShare, s.energy / energyCapacity(member));
        }
        s.energy = energyAfterTravel(s.energy, branch.travelToRejoin);
      }
    }
  }

  const skipped = schedule.stops.filter((stop) => stop.status !== 'ok').length;
  const overtime = Math.max(0, schedule.returnAt - context.dayEnd);
  const lunchTimeCovered = schedule.returnAt >= MEAL_WINDOW.to && schedule.stops.some((stop) => stop.status === 'ok');

  const memberDays = members.map((member): MemberDay => {
    const s = state.get(member.id)!;
    const missedLunch = lunchTimeCovered && !s.hadLunch;
    const rushed = Math.max(0, s.stops - COMFORTABLE_STOPS[member.pace]);
    const exhaustion = Math.max(0, -s.lowestShare * energyCapacity(member));
    const score =
      s.score -
      (missedLunch ? LUNCH_MISSED_PENALTY : 0) -
      rushed * RUSHED_PENALTY_PER_STOP -
      skipped * SKIPPED_STOP_PENALTY -
      overtime * OVERTIME_PENALTY_PER_MIN -
      exhaustion * EXHAUSTION_PENALTY_PER_UNIT;
    return { memberId: member.id, score, lowestEnergyShare: s.lowestShare, missedLunch };
  });

  return {
    schedule,
    outcomes,
    members: memberDays,
    welfare: welfare(memberDays),
    visitedPlaceIds: outcomes.flatMap(({ scheduled }) => (scheduled.stop.kind === 'place' ? [scheduled.stop.placeId] : [])),
    sideTripPlaceIds: [...sideTrips, ...(branch ? branch.stops.map((own) => own.placeId) : [])],
    ...(branch ? { branch } : {}),
  };
}

export function welfare(memberDays: MemberDay[]): number {
  if (memberDays.length === 0) return 0;
  const total = memberDays.reduce((sum, day) => sum + day.score, 0);
  const worst = Math.min(...memberDays.map((day) => day.score));
  return total + FAIRNESS * memberDays.length * worst;
}

function savedEnergyValue(member: Member, afterMain: number, afterSide: number): number {
  const shareAfterMain = afterMain / energyCapacity(member);
  const need = Math.min(1.5, Math.max(0, 1 - shareAfterMain / LOW_ENERGY_SHARE));
  return SAVED_ENERGY_VALUE * need * Math.max(0, afterSide - afterMain);
}

function ate(state: MemberState, at: number, isLunch: boolean): void {
  state.lastMealEnd = at;
  if (isLunch) state.hadLunch = true;
}

function chooseSplit(
  place: Place,
  scheduled: ScheduledStop,
  context: DayContext,
  splitGain: (member: Member, alternative: Alternative) => number,
  energyShare: (member: Member) => number,
  mayChoose: boolean,
): Split | undefined {
  const { members } = context;
  const blocked = members.some((member) => !canAccess(member, place));
  const worthOrganising = place.category !== 'food' && scheduled.end - scheduled.start >= MIN_SPLIT_MINUTES;
  if (!blocked && (!mayChoose || !worthOrganising)) return undefined;

  let best: { split: Split; gain: number } | undefined;
  for (const alternative of sideTripsFor(place, scheduled, context)) {
    // Each member's gain is asked several times below (who wants to go, family rules, the total); work it out once.
    const gains = new Map<string, number>();
    const gainOf = (member: Member) => {
      let gain = gains.get(member.id);
      if (gain === undefined) {
        gain = splitGain(member, alternative);
        gains.set(member.id, gain);
      }
      return gain;
    };
    const wanted = members.filter((member) => !canAccess(member, place) || gainOf(member) > SPLIT_COST);
    const leavers = withFamilyRules(wanted, members, gainOf);
    if (!leavers || leavers.length === 0) continue;

    const mandatory = leavers.some((member) => !canAccess(member, place));
    // Nobody is sent away from a place they asked to see (unless they physically cannot go in).
    if (!mandatory && leavers.some((member) => member.mustSee?.includes(place.id))) continue;
    if (!mandatory && leavers.length > Math.floor(members.length / 2)) continue;
    if (alternative.kind === 'place' && leavers.some((member) => !canAccess(member, context.places.get(alternative.placeId)!))) continue;

    const gain = leavers.reduce((sum, member) => sum + gainOf(member), 0) - SPLIT_COST * leavers.length;
    if (!mandatory && (!mayChoose || gain <= 0)) continue;
    if (!best || gain > best.gain) {
      const reason = reasonFor(leavers, place, scheduled, context, energyShare);
      best = { split: { memberIds: leavers.map((m) => m.id), alternative, reason }, gain };
    }
  }
  return best?.split;
}

/**
 * Adjusts a proposed subgroup so neither side breaks family rules. Returns
 * undefined when no valid split exists.
 */
function withFamilyRules(proposed: Member[], everyone: Member[], gainOf: (member: Member) => number): Member[] | undefined {
  const leaving = new Set(proposed.map((member) => member.id));
  const side = (isLeaving: boolean) => everyone.filter((member) => leaving.has(member.id) === isLeaving);

  // A child stays with an adult on whichever side they are: move the adult who
  // gains most (or, moving back, loses least) from the switch.
  for (const isLeaving of [true, false]) {
    if (!hasUnaccompaniedChild(side(isLeaving))) continue;
    const candidates = side(!isLeaving).filter((m) => m.ageBand === 'adult' && m.mobility === 'full');
    const companion = candidates.sort((a, b) => (isLeaving ? gainOf(b) - gainOf(a) : gainOf(a) - gainOf(b)))[0];
    if (!companion) return undefined;
    if (isLeaving) leaving.add(companion.id);
    else leaving.delete(companion.id);
  }

  const alone = side(true);
  if (alone.length === 1 && needsCompany(alone[0]!)) {
    const companion = side(false)
      .filter((m) => isGuardian(m) && m.mobility === 'full')
      .sort((a, b) => gainOf(b) - gainOf(a))[0];
    if (!companion) return undefined;
    leaving.add(companion.id);
  }

  if (hasUnaccompaniedChild(side(false))) return undefined;
  return side(true);
}

/** Someone who can look after a child on the move: an adult or senior who walks without help. */
const isGuardian = (member: Member) => (member.ageBand === 'adult' || member.ageBand === 'senior') && member.mobility === 'full';
const needsCompany = (member: Member) => member.ageBand !== 'adult' || member.mobility !== 'full';
const hasUnaccompaniedChild = (group: Member[]) => group.some((m) => m.ageBand === 'child') && !group.some(isGuardian);

/** A café break, plus nearby places that fit inside the group's visit with travel both ways. */
function sideTripsFor(place: Place, scheduled: ScheduledStop, context: DayContext): Alternative[] {
  const available = scheduled.end - scheduled.start;
  const places = (context.nearby.get(place.id) ?? []).flatMap((other): Alternative[] => {
    if (other.category === 'food' || context.usedPlaceIds.has(other.id) || other.closedOn.includes(context.weekday)) return [];
    const there = travelMinutes(context.city, place, other, scheduled.start);
    const back = travelMinutes(context.city, other, place, scheduled.end);
    const minutes = Math.min(other.visit.typical, available - there - back);
    const arrive = scheduled.start + there;
    const open = other.hours.some((window) => window.open <= arrive && window.close >= arrive + minutes);
    return minutes >= other.visit.min && open ? [{ kind: 'place', placeId: other.id, minutes }] : [];
  });
  return [{ kind: 'rest-nearby' }, ...places];
}

function reasonFor(
  leavers: Member[],
  place: Place,
  scheduled: ScheduledStop,
  context: DayContext,
  energyShare: (member: Member) => number,
): SplitReason {
  if (leavers.some((member) => !canAccess(member, place))) return 'access';
  if (leavers.some((member) => energyShare(member) < TIRED_SHARE)) return 'tired';
  if (place.effort >= 0.6 && leavers.some((member) => member.ageBand === 'senior' || member.mobility !== 'full')) return 'effort';
  const temperature = temperatureC(context.city, context.month, (scheduled.start + scheduled.end) / 2);
  if (place.outdoor >= 0.6 && temperature >= 32) return 'heat';
  return 'interest';
}

// ---- a subgroup's own route ---------------------------------------------------

/** A subgroup's own route must make the day better than this, in welfare, to be planned. */
const BRANCH_MIN_GAIN = 3;
/** At most this many stops of the day are left out by the subgroup. */
const BRANCH_MAX_SKIPPED = 3;
/** The subgroup may reach the meeting stop this many minutes after the others. */
const BRANCH_LATE_MINUTES = 15;
/** Places considered for a subgroup's route, best first, and how many may follow the first. */
const BRANCH_POOL = 6;
const BRANCH_SECOND = 3;

/**
 * Looks for the best moment for part of the family to take a route of its own: after one stop they
 * go by cab to one or two places that suit them better than the stops the others go on to, and
 * everyone meets again at a later stop of the day. Each candidate is timed (cab legs, opening
 * hours) and judged by the same day evaluation as everything else, with family rules on both
 * sides; it is kept only if the whole day, for everyone, comes out better.
 */
export function bestBranch(route: Stop[], context: DayContext, base: DayEvaluation): DayEvaluation {
  const { members } = context;
  if (members.length < 2) return base;
  const stops = base.schedule.stops;
  const placeIndexes = stops.flatMap((scheduled, index) => (scheduled.status === 'ok' && scheduled.stop.kind === 'place' ? [index] : []));
  if (placeIndexes.length < 3) return base;
  const onRoute = new Set(placeIndexes.map((index) => (stops[index]!.stop as { placeId: string }).placeId));
  const pool = [...context.places.values()].filter(
    (place) => place.category !== 'food' && !place.meal && !onRoute.has(place.id) && !context.usedPlaceIds.has(place.id) && !place.closedOn.includes(context.weekday),
  );
  const outcomeAt = new Map(base.outcomes.map((outcome) => [stops.indexOf(outcome.scheduled), outcome]));
  let best = base;

  for (let a = 0; a < placeIndexes.length; a++) {
    for (let b = a + 2; b < placeIndexes.length && b - a - 1 <= BRANCH_MAX_SKIPPED; b++) {
      const leaveIndex = placeIndexes[a]!;
      const rejoinIndex = placeIndexes[b]!;
      const leave = stops[leaveIndex]!;
      const rejoin = stops[rejoinIndex]!;
      const from = context.places.get((leave.stop as { placeId: string }).placeId)!;
      const to = context.places.get((rejoin.stop as { placeId: string }).placeId)!;
      const skippedIndexes = stops.map((_, index) => index).filter((index) => index > leaveIndex && index < rejoinIndex && stops[index]!.status === 'ok');
      const skippedPlaces = skippedIndexes.flatMap((index) => (stops[index]!.stop.kind === 'place' ? [context.places.get((stops[index]!.stop as { placeId: string }).placeId)!] : []));
      // What each member gets from the stops they would leave out, as the plan stands.
      const givenUp = (member: Member) => skippedIndexes.reduce((sum, index) => sum + (outcomeAt.get(index)?.utilities[member.id] ?? 0), 0);
      const skippedInterest = (member: Member) => (skippedPlaces.length === 0 ? 0 : skippedPlaces.reduce((sum, place) => sum + interest(member.taste, place), 0) / skippedPlaces.length);

      const ranked = pool
        .map((place) => ({ place, pull: Math.max(...members.map((member) => interest(member.taste, place) - skippedInterest(member))) }))
        .filter(({ pull }) => pull > 0.05)
        .sort((x, y) => y.pull - x.pull)
        .slice(0, BRANCH_POOL)
        .map(({ place }) => place);

      const sequences: Place[][] = [];
      ranked.forEach((first, at) => {
        sequences.push([first]);
        for (const second of ranked.slice(0, BRANCH_SECOND)) if (second !== first && at < BRANCH_SECOND) sequences.push([first, second]);
      });

      for (const sequence of sequences) {
        const timed = timeBranch(from, to, sequence, leave.end, rejoin.start + BRANCH_LATE_MINUTES, context);
        if (!timed) continue;
        // Rough gain per member, before the full check: their own places against the stops they give up.
        const estimate = (member: Member) =>
          timed.stops.reduce((sum, own) => {
            const place = context.places.get(own.placeId)!;
            return sum + visitUtility(member, place, { minutes: own.end - own.start, temperatureC: temperatureC(context.city, context.month, own.start), crowd: crowdAt(place, own.start), inMealWindow: false, energy: energyCapacity(member) * 0.7, recentlyAte: true });
          }, 0) - givenUp(member);
        const wanted = members.filter((member) => estimate(member) > SPLIT_COST && sequence.every((place) => canAccess(member, place)) && !skippedPlaces.some((place) => member.mustSee?.includes(place.id)));
        if (wanted.length === 0) continue;
        const leavers = withFamilyRules(wanted, members, estimate);
        if (!leavers || leavers.length === 0 || leavers.length > Math.floor(members.length / 2)) continue;
        if (leavers.some((member) => !sequence.every((place) => canAccess(member, place)) || skippedPlaces.some((place) => member.mustSee?.includes(place.id)))) continue;

        const branch: Branch = { memberIds: leavers.map((member) => member.id), leaveIndex, rejoinIndex, ...timed };
        const evaluation = evaluateDay(route, context, branch);
        if (evaluation.welfare > best.welfare + BRANCH_MIN_GAIN) best = evaluation;
      }
    }
  }
  return best;
}

/** Times a subgroup's places between leaving one stop and meeting the others at a later one, or null if it does not fit. */
function timeBranch(
  from: Place,
  to: Place,
  sequence: Place[],
  leaveAt: number,
  latestArrival: number,
  context: DayContext,
): Pick<Branch, 'stops' | 'arriveAtRejoin' | 'travelToRejoin'> | null {
  for (const length of ['typical', 'min'] as const) {
    let clock = leaveAt;
    let at: Place = from;
    const timed: BranchStop[] = [];
    let fits = true;
    for (const place of sequence) {
      const travelIn = travelMinutes(context.city, at, place, clock, context.delay(clock));
      const arrive = clock + travelIn;
      const window = place.hours.find((hours) => hours.close > arrive);
      if (!window) {
        fits = false;
        break;
      }
      const start = Math.max(arrive, window.open);
      const minutes = Math.min(place.visit[length], window.close - start);
      if (minutes < place.visit.min) {
        fits = false;
        break;
      }
      timed.push({ placeId: place.id, travelIn, arrive, start, end: start + minutes });
      clock = start + minutes;
      at = place;
    }
    if (!fits) continue;
    const travelToRejoin = travelMinutes(context.city, at, to, clock, context.delay(clock));
    const arriveAtRejoin = clock + travelToRejoin;
    if (arriveAtRejoin <= latestArrival) return { stops: timed, arriveAtRejoin, travelToRejoin };
  }
  return null;
}
