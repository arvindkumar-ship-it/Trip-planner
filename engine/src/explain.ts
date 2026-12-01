import { temperatureC } from './environment';
import { MEAL_WINDOW } from './experience';
import type { Branch, DayEvaluation, Split, VisitOutcome } from './groupDay';
import type { City, Member, Place } from './model';
import type { PlanBranch, PlanDay, PlanRest, PlanSplit, PlanVisit } from './plan';
import type { DayRobustness } from './robustness';
import { interest, topTags } from './taste';
import { WEEKDAY_NAMES, toClock } from './time';

/**
 * Turns the numbers behind a day into reasons a family can check for
 * themselves: who a stop is for, why at this hour, and why the group splits.
 * Every sentence is derived from the same values the optimizer used.
 */

const FAN_THRESHOLD = 0.6;
const CROWD_REASON_SHARE = 0.65;
const HEAT_REASON_GAP_C = 4;

export interface ExplainContext {
  city: City;
  places: Map<string, Place>;
  members: Member[];
  date: string;
  month: number;
  dayStart: number;
  /** Weekdays the trip covers, to explain closures that shaped the plan. */
  tripWeekdays: number[];
}

export function describeDay(evaluation: DayEvaluation, robustness: DayRobustness, context: ExplainContext): PlanDay {
  const items = evaluation.outcomes.map((outcome) => (outcome.scheduled.stop.kind === 'rest' ? restItem(outcome, context) : visitItem(outcome, context)));
  const visits = items.filter((item): item is PlanVisit => item.kind === 'visit');

  return {
    date: context.date,
    weekday: WEEKDAY_NAMES[new Date(`${context.date}T00:00:00Z`).getUTCDay()]!,
    items,
    ...(evaluation.branch ? { branch: describeBranch(evaluation, evaluation.branch, context) } : {}),
    leaveAt: toClock(context.dayStart),
    returnAt: toClock(evaluation.schedule.returnAt),
    travelMinutes: evaluation.schedule.travelTotal,
    ticketsInrPerPerson: visits.reduce((sum, visit) => sum + (visit.split ? 0 : visit.ticketInr), 0),
    robustness: { ...robustness, returnP50: toClock(robustness.returnP50), returnP90: toClock(robustness.returnP90) },
  };
}

function visitItem(outcome: VisitOutcome, context: ExplainContext): PlanVisit {
  const { scheduled } = outcome;
  const place = context.places.get(scheduled.stop.kind === 'place' ? scheduled.stop.placeId : '')!;

  return {
    kind: 'visit',
    placeId: place.id,
    name: place.name,
    area: place.area,
    category: place.category,
    start: toClock(scheduled.start),
    end: toClock(scheduled.end),
    travelMinutes: scheduled.travelIn,
    temperatureC: Math.round(outcome.temperatureC),
    crowdPercent: Math.round(outcome.crowd * 100),
    ticketInr: place.ticketInr,
    reasons: visitReasons(place, outcome, context),
    scores: Object.fromEntries(Object.entries(outcome.utilities).map(([id, value]) => [id, round1(value)])),
    split: outcome.split && describeSplit(outcome.split, place, outcome, context),
  };
}

function restItem(outcome: VisitOutcome, context: ExplainContext): PlanRest {
  const { scheduled } = outcome;
  const peak = Math.round(temperatureC(context.city, context.month, 15 * 60));
  const reasons = ['Back at base to recharge, so the evening is not spent exhausted.'];
  if (peak >= 32) reasons.push(`Skips the hottest hours, around ${peak}°C at 15:00.`);
  return { kind: 'rest', start: toClock(scheduled.start), end: toClock(scheduled.end), travelMinutes: scheduled.travelIn, reasons };
}

function visitReasons(place: Place, outcome: VisitOutcome, context: ExplainContext): string[] {
  const reasons: string[] = [];
  const stayers = context.members.filter((member) => !outcome.split?.memberIds.includes(member.id));

  const fans = stayers
    .map((member) => ({ member, score: interest(member.taste, place) }))
    .filter(({ score }) => score >= FAN_THRESHOLD)
    .sort((a, b) => b.score - a.score);
  if (fans.length > 0) {
    const shared = place.tags.filter((tag) => fans.some(({ member }) => topTags(member.taste, 4).includes(tag)));
    const forWhom = joinNames(fans.map(({ member }) => member.name));
    reasons.push(shared.length > 0 ? `For ${forWhom}: ${shared.join(', ')}.` : `A strong match for ${forWhom}.`);
  }

  const peakCrowd = Math.max(...place.crowd);
  if (peakCrowd > 0 && outcome.crowd <= peakCrowd * CROWD_REASON_SHARE) {
    reasons.push('Quieter than usual at this hour.');
  }

  const hottest = temperatureC(context.city, context.month, 15 * 60);
  if (place.outdoor >= 0.5 && hottest - outcome.temperatureC >= HEAT_REASON_GAP_C) {
    reasons.push(`Mostly outdoors, so it is placed at about ${Math.round(outcome.temperatureC)}°C instead of ${Math.round(hottest)}°C mid-afternoon.`);
  }

  if (place.meal) {
    const isLunch = outcome.scheduled.start >= MEAL_WINDOW.from && outcome.scheduled.start <= MEAL_WINDOW.to;
    const kitchen = place.meal.pureVeg ? 'pure-vegetarian kitchen' : 'kitchen that also serves non-vegetarian food';
    reasons.push(isLunch ? `Lunch stop with a ${kitchen}.` : `Snack and tea stop with a ${kitchen}.`);
  }

  const closing = place.hours.find((window) => window.open <= outcome.scheduled.start && window.close >= outcome.scheduled.end);
  if (closing && closing.close - outcome.scheduled.end <= 60) reasons.push(`Closes at ${toClock(closing.close)}, so it cannot come later.`);
  const closedDuringTrip = place.closedOn.filter((day) => context.tripWeekdays.includes(day));
  if (closedDuringTrip.length > 0) reasons.push(`Closed on ${closedDuringTrip.map((day) => WEEKDAY_NAMES[day]).join(' and ')}, so it is placed on another day.`);

  return reasons;
}

function describeSplit(split: Split, place: Place, outcome: VisitOutcome, context: ExplainContext): PlanSplit {
  const names = joinNames(context.members.filter((member) => split.memberIds.includes(member.id)).map((member) => member.name));
  const other = split.alternative.kind === 'place' ? context.places.get(split.alternative.placeId) : undefined;
  const activity = other ? `Visit ${other.name}` : 'Rest at a café or shaded spot nearby';

  const why: Record<Split['reason'], string> = {
    access: `${place.name} has steps a wheelchair cannot manage.`,
    effort: `${place.name} is a steep, tiring visit; ${names} save energy for later.`,
    heat: `${place.name} is mostly outdoors at ${Math.round(outcome.temperatureC)}°C.`,
    tired: `${names} are running low on energy by this point in the day.`,
    interest: other ? `${names} would enjoy ${other.name} more, and it is close by.` : `${names} would enjoy a break more than this stop.`,
  };

  return { memberIds: split.memberIds, activity, placeId: other?.id, why: `${why[split.reason]} Everyone regroups at the exit.` };
}

function describeBranch(evaluation: DayEvaluation, branch: Branch, context: ExplainContext): PlanBranch {
  const stops = evaluation.schedule.stops;
  const placeOf = (index: number) => context.places.get((stops[index]!.stop as { placeId: string }).placeId)!;
  const leavers = context.members.filter((member) => branch.memberIds.includes(member.id));
  const names = joinNames(leavers.map((member) => member.name));
  const own = branch.stops.map((stop) => context.places.get(stop.placeId)!);
  const skipped = stops.flatMap((scheduled, index) => (index > branch.leaveIndex && index < branch.rejoinIndex && scheduled.status === 'ok' && scheduled.stop.kind === 'place' ? [scheduled.stop.placeId] : []));
  const liked = own.filter((place) => leavers.some((member) => interest(member.taste, place) >= FAN_THRESHOLD)).map((place) => place.name);
  return {
    memberIds: branch.memberIds,
    leaveAfter: placeOf(branch.leaveIndex).id,
    rejoinAt: placeOf(branch.rejoinIndex).id,
    skipped,
    stops: branch.stops.map((stop) => ({ placeId: stop.placeId, name: context.places.get(stop.placeId)!.name, start: toClock(stop.start), end: toClock(stop.end), travelMinutes: stop.travelIn })),
    arriveAtRejoin: toClock(branch.arriveAtRejoin),
    travelToRejoin: branch.travelToRejoin,
    why: `${names} would enjoy ${joinNames((liked.length > 0 ? liked : own.map((place) => place.name)))} more than the stops in between, so they take a cab there and meet everyone at ${placeOf(branch.rejoinIndex).name}.`,
  };
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

const round1 = (value: number) => Math.round(value * 10) / 10;
