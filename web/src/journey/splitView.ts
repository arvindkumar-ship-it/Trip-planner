import type { LatLng, MapDayData, MapStop } from '../api';
import { nameList } from './lib';

/** A stop where the family parts for a while and meets again before driving on. */
export interface SplitView {
  stop: MapStop;
  memberIds: string[];
  names: string[];
  activity: string;
  /** Where the split-off members go; without a place of their own they stay close by. */
  at: LatLng;
  placeName: string | null;
}

/** The split at a stop of the day, if the plan has one there. */
export function splitOf(day: MapDayData, stopId: string | undefined): SplitView | null {
  if (!stopId) return null;
  const stop = day.stops.find((entry) => entry.id === stopId && entry.split);
  if (!stop?.split) return null;
  const split = stop.split;
  return {
    stop,
    memberIds: split.memberIds,
    names: split.names,
    activity: split.activity,
    at: split.at ? { lat: split.at.lat, lng: split.at.lng } : { lat: stop.lat + 0.0006, lng: stop.lng + 0.0008 },
    placeName: split.at?.name ?? null,
  };
}

/** One line for the step card: who goes where, and that everyone meets again at the stop. */
export function splitNote(split: SplitView): string {
  const who = nameList(split.names);
  const what = split.activity.charAt(0).toLowerCase() + split.activity.slice(1);
  return split.placeName
    ? `At ${split.stop.name}, ${who} go to ${split.placeName} (${what}). Everyone meets again here.`
    : `At ${split.stop.name}, ${who} ${what} while the others go round. Everyone meets again here.`;
}

/** The label drawn where the split-off members go. */
export function splitLabel(split: SplitView): string {
  const where = split.placeName ?? split.activity;
  return `${nameList(split.names)}: ${where.length > 34 ? `${where.slice(0, 33)}…` : where}`;
}

/**
 * A subgroup's own route on the drive-by-drive view: the drives it spans (from the drive leaving
 * the stop where they split to the drive reaching the stop where everyone meets), and the points
 * of their cab route.
 */
export interface BranchView {
  /** Step (drive) indexes: the first drive after the split and the drive into the meeting stop. */
  firstStep: number;
  lastStep: number;
  leave: MapStop;
  rejoin: MapStop;
  names: string[];
  memberIds: string[];
  stops: Array<LatLng & { id: string; name: string; start: string; end: string }>;
  arriveAtRejoin: string;
  /** Cab legs: split stop → own places → meeting stop. */
  legs: LatLng[][];
}

export function branchOf(day: MapDayData, legs: Array<{ stopId?: string }>): BranchView | null {
  const branch = day.branch;
  if (!branch) return null;
  const leave = day.stops.find((stop) => stop.id === branch.leaveStopId);
  const rejoin = day.stops.find((stop) => stop.id === branch.rejoinStopId);
  const leaveLeg = legs.findIndex((leg) => leg.stopId === branch.leaveStopId);
  const lastStep = legs.findIndex((leg) => leg.stopId === branch.rejoinStopId);
  if (!leave || !rejoin || leaveLeg < 0 || lastStep <= leaveLeg) return null;
  const points: LatLng[] = [leave, ...branch.stops, rejoin];
  return {
    firstStep: leaveLeg + 1,
    lastStep,
    leave,
    rejoin,
    names: branch.names,
    memberIds: branch.memberIds,
    stops: branch.stops,
    arriveAtRejoin: branch.arriveAtRejoin,
    legs: points.slice(1).map((point, index) => [points[index]!, point]),
  };
}

/** One line: who goes where by cab, and where and when everyone meets again. */
export function branchNote(branch: BranchView): string {
  const own = nameList(branch.stops.map((stop) => stop.name));
  return `After ${branch.leave.name}, ${nameList(branch.names)} take a cab to ${own}, and everyone meets at ${branch.rejoin.name} around ${branch.arriveAtRejoin}.`;
}
