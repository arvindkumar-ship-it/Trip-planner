import type { LatLng, MapDayData, MapStop, RoadRoute } from '../api';
import { minutesOf } from './lib';
import { along } from './roads';

/**
 * A day as a timeline: when the family is on the road (and along which road) and when they are
 * at a stop, with the members who split off somewhere else for part of it. Visit in 3D replays
 * it; the live screen reads the next stop from it.
 */

export type Phase =
  | { kind: 'move'; from: number; to: number; segment: number; drive: boolean }
  | { kind: 'stay'; from: number; to: number; stop: number };

export interface DayTimeline {
  phases: Phase[];
  start: number;
  end: number;
}

const DRIVE_DAY_START = 9 * 60;

export function timelineOf(day: MapDayData): DayTimeline {
  const phases: Phase[] = [];
  const segments = day.segments;
  let segment = 0;
  if (day.stops.length === 0) {
    // A drive-only day: one drive from mid-morning.
    let at = DRIVE_DAY_START;
    for (const [index, leg] of segments.entries()) {
      phases.push({ kind: 'move', from: at, to: at + leg.minutes, segment: index, drive: leg.kind === 'drive' });
      at += leg.minutes;
    }
    return { phases, start: DRIVE_DAY_START, end: at };
  }
  const first = day.stops[0]!;
  if (segments[0]?.kind === 'drive') {
    const arrive = minutesOf(first.start) - first.travelMinutes;
    phases.push({ kind: 'move', from: arrive - segments[0].minutes, to: arrive, segment: 0, drive: true });
    segment = 1;
  }
  day.stops.forEach((stop, index) => {
    const start = minutesOf(stop.start);
    if (segments[segment]) {
      phases.push({ kind: 'move', from: start - stop.travelMinutes, to: start, segment, drive: false });
      segment++;
    }
    phases.push({ kind: 'stay', from: start, to: minutesOf(stop.end), stop: index });
  });
  const last = day.stops[day.stops.length - 1]!;
  if (segments[segment]) {
    const leave = minutesOf(last.end);
    phases.push({ kind: 'move', from: leave, to: leave + segments[segment]!.minutes, segment, drive: false });
  }
  return { phases, start: phases[0]!.from, end: phases[phases.length - 1]!.to };
}

export interface Where extends LatLng {
  bearing: number;
  phase: Phase | null;
  /** The stop the group is at, if any. */
  stop: MapStop | null;
}

/** Where the group is at minute `t` of the day, along the real roads when they are known. */
export function groupAt(day: MapDayData, timeline: DayTimeline, roads: RoadRoute[], t: number): Where {
  const phases = timeline.phases;
  if (phases.length === 0) return { lat: day.segments[0]?.from.lat ?? 0, lng: day.segments[0]?.from.lng ?? 0, bearing: 0, phase: null, stop: null };
  const phase = phases.find((entry) => t >= entry.from && t <= entry.to) ?? (t < timeline.start ? phases[0]! : phases[phases.length - 1]!);
  if (phase.kind === 'stay') {
    const stop = day.stops[phase.stop]!;
    return { lat: stop.lat, lng: stop.lng, bearing: 0, phase, stop };
  }
  const road = roads[phase.segment];
  const leg = day.segments[phase.segment]!;
  const fraction = t <= phase.from ? 0 : t >= phase.to ? 1 : (t - phase.from) / Math.max(1, phase.to - phase.from);
  const coordinates = road && road.coordinates.length >= 2 ? road.coordinates : ([[leg.from.lng, leg.from.lat], [leg.to.lng, leg.to.lat]] as Array<[number, number]>);
  const point = along(coordinates, fraction);
  return { ...point, phase, stop: null };
}

/** Members (by the plan's member id) who are away from the group at a stop, and where. */
export function splitAt(where: Where): { memberIds: string[]; at: LatLng; activity: string } | null {
  const split = where.stop?.split;
  if (!split || !where.stop) return null;
  // Without a separate place, the split-off members wait close by (a café, the shade): drawn a few metres off.
  const at = split.at ?? { lat: where.stop.lat + 0.0006, lng: where.stop.lng + 0.0008 };
  return { memberIds: split.memberIds, at, activity: split.activity };
}

export interface LaneBlock {
  from: number;
  to: number;
  kind: 'road' | 'stop' | 'split' | 'rest';
  label: string;
}

/** One lane per traveller: what each person is doing through the day. */
export function lanesOf(day: MapDayData, timeline: DayTimeline, memberIds: string[]): Map<string, LaneBlock[]> {
  const lanes = new Map<string, LaneBlock[]>(memberIds.map((id) => [id, []]));
  for (const phase of timeline.phases) {
    for (const id of memberIds) {
      const lane = lanes.get(id)!;
      if (phase.kind === 'move') lane.push({ from: phase.from, to: phase.to, kind: 'road', label: phase.drive ? 'Drive between cities' : 'On the road' });
      else {
        const stop = day.stops[phase.stop]!;
        const away = stop.split?.memberIds.includes(id);
        lane.push({ from: phase.from, to: phase.to, kind: stop.rest ? 'rest' : away ? 'split' : 'stop', label: away ? stop.split!.activity : stop.name });
      }
    }
  }
  return lanes;
}

/** The stop the family should head to next at minute `now`, and whether they are already there. */
export function nextStop(day: MapDayData, now: number): { stop: MapStop; index: number; here: boolean } | null {
  for (const [index, stop] of day.stops.entries()) {
    if (stop.rest) continue;
    if (now < minutesOf(stop.end)) return { stop, index, here: now >= minutesOf(stop.start) };
  }
  return null;
}
