import { travelMinutes, windowFor, type Point } from './environment';
import type { City, Place, Weekday } from './model';

/** One step of a day's route: a place, or a rest back at the group's base. */
export type Stop = { kind: 'place'; placeId: string } | { kind: 'rest' };

export const REST_MINUTES = 90;

export type StopStatus = 'ok' | 'closed-today' | 'too-late';

export interface ScheduledStop {
  stop: Stop;
  status: StopStatus;
  /** Minutes of travel to reach this stop. */
  travelIn: number;
  arrive: number;
  start: number;
  end: number;
}

export interface DaySchedule {
  stops: ScheduledStop[];
  returnAt: number;
  travelTotal: number;
}

export interface ScheduleContext {
  city: City;
  places: Map<string, Place>;
  base: Point;
  weekday: Weekday;
  dayStart: number;
  /** Multiplier on driving time for the leg leaving at `departAt`. */
  delay: (departAt: number) => number;
}

/**
 * Walks a route through the day. A stop that is closed that weekday, or that
 * can no longer be visited for its minimum time before closing, is skipped:
 * that is what a family on the ground would do, so plans and simulations
 * share one rule.
 */
export function simulateDay(route: Stop[], context: ScheduleContext): DaySchedule {
  const stops: ScheduledStop[] = [];
  let location: Point = context.base;
  let clock = context.dayStart;
  let travelTotal = 0;

  for (const stop of route) {
    const place = stop.kind === 'place' ? context.places.get(stop.placeId) : undefined;
    const destination: Point = place ?? context.base;
    const travelIn = travelMinutes(context.city, location, destination, clock, context.delay(clock));
    const arrive = clock + travelIn;

    const slot = place ? visitSlot(place, arrive, context.weekday) : { status: 'ok' as const, start: arrive, end: arrive + REST_MINUTES };
    stops.push({ stop, status: slot.status, travelIn, arrive, start: slot.start, end: slot.end });
    if (slot.status !== 'ok') continue;

    travelTotal += travelIn;
    location = destination;
    clock = slot.end;
  }

  const travelHome = travelMinutes(context.city, location, context.base, clock, context.delay(clock));
  return { stops, returnAt: clock + travelHome, travelTotal: travelTotal + travelHome };
}

function visitSlot(place: Place, arrive: number, weekday: Weekday): { status: StopStatus; start: number; end: number } {
  if (place.closedOn.includes(weekday)) return { status: 'closed-today', start: arrive, end: arrive };

  const window = windowFor(place, arrive);
  if (!window) return { status: 'too-late', start: arrive, end: arrive };

  const start = Math.max(arrive, window.open);
  const minutes = Math.min(place.visit.typical, window.close - start);
  if (minutes < place.visit.min) return { status: 'too-late', start, end: start };
  return { status: 'ok', start, end: start + minutes };
}

export const isPlaceStop = (stop: Stop): stop is { kind: 'place'; placeId: string } => stop.kind === 'place';
