import type { DayAssessment } from '@raahgir/engine';
import { findCity } from './index';
import type { ItineraryVersion } from './replan';

/**
 * What a map needs from an itinerary version: pins, and for every day the
 * points of its route in order with the minutes between them. Positions come
 * from the catalogue. Every minute is an estimate (the planner's own road
 * times with slack), never live traffic. Nothing here changes the itinerary.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

export interface MapPin extends LatLng {
  id: string;
  /** A place can play several roles: the first base is both pickup and stay. */
  roles: Array<'pickup' | 'drop' | 'stay' | 'activity'>;
  name: string;
  /** Trip day numbers (from 1) on which an activity pin is visited. */
  days: number[];
}

export interface MapStop extends LatLng {
  /** The stop's id in a reorder request: a place id, or "~rest" at base. */
  id: string;
  name: string;
  rest: boolean;
  start: string;
  end: string;
  /** Minutes on the road before this stop (estimated). */
  travelMinutes: number;
  /** The place's category (fort, temple, food...), absent for a rest. */
  category?: string;
  /** Part of the group does something else during this stop. */
  split?: MapSplit;
}

/** While the rest of the group is at a stop, some members are elsewhere. */
export interface MapSplit {
  memberIds: string[];
  /** The members' names, in the same order as memberIds. */
  names: string[];
  activity: string;
  placeId?: string;
  /** Where the split-off members are; absent when they stay at the stop itself (rest in the car, a café inside). */
  at?: LatLng & { name: string };
  why: string;
}

/** Part of the group on a route of its own: they leave after one stop and meet the others at a later one. */
export interface MapBranch {
  memberIds: string[];
  names: string[];
  /** Stop ids (place ids) where they leave and where everyone meets again. */
  leaveStopId: string;
  rejoinStopId: string;
  /** Their own places, in order. */
  stops: Array<LatLng & { id: string; name: string; start: string; end: string }>;
  arriveAtRejoin: string;
  why: string;
}

export interface MapSegment {
  from: LatLng;
  to: LatLng;
  minutes: number;
  kind: 'drive' | 'local';
}

export interface MapDay {
  dayNumber: number;
  date: string;
  cityId: string;
  cityName: string;
  /** The stops in the order of the day, rests included. Drag-and-drop reorders these. */
  stops: MapStop[];
  segments: MapSegment[];
  /** The tiredness level and any overpacking flags for the day, as judged by the planner. */
  assessment: DayAssessment | null;
  /** True when there is more than one stop to put in order. */
  editable: boolean;
  /** A subgroup's own route for part of the day, if the plan has one. */
  branch?: MapBranch;
}

export interface ItineraryMap {
  /** Every traveller, by id, so a client can draw them as people. */
  members: Array<{ id: string; name: string }>;
  pins: MapPin[];
  days: MapDay[];
  basis: 'estimated';
}

const key = (point: LatLng): string => `${point.lat.toFixed(4)},${point.lng.toFixed(4)}`;

export function itineraryMap(version: ItineraryVersion): ItineraryMap {
  const pins = new Map<string, MapPin>();
  const pin = (point: LatLng, name: string, role: MapPin['roles'][number], day?: number, id?: string): void => {
    const existing = pins.get(key(point));
    if (existing) {
      if (!existing.roles.includes(role)) existing.roles.push(role);
      if (day && !existing.days.includes(day)) existing.days.push(day);
      if (role !== 'activity' && existing.roles.includes('activity') && !id) existing.name = name;
      return;
    }
    pins.set(key(point), { id: id ?? `pin-${pins.size + 1}`, roles: [role], name, lat: point.lat, lng: point.lng, days: day ? [day] : [] });
  };

  const days: MapDay[] = [];
  const { legs } = version.plan;
  const members = new Map<string, string>();
  for (const leg of legs) for (const member of leg.plan?.members ?? leg.transfer?.plan?.members ?? []) members.set(member.memberId, member.name);
  legs.forEach((leg, legIndex) => {
    const city = findCity(leg.cityId);
    if (!city) return;
    const base = city.defaultBase;
    pin(base, `Stay in ${leg.cityName}`, 'stay');
    if (legIndex === 0) pin(base, `Pickup in ${leg.cityName}`, 'pickup');
    if (legIndex === legs.length - 1) pin(base, `Drop in ${leg.cityName}`, 'drop');

    const parts = [
      ...(leg.transfer?.plan ? [{ plan: leg.transfer.plan, drive: leg.transfer }] : []),
      ...(leg.plan ? [{ plan: leg.plan, drive: undefined }] : []),
    ];
    if (leg.transfer && !leg.transfer.plan) {
      // A drive-only day has no stops to order, but it is still a line on the map.
      const from = findCity(leg.transfer.fromCityId)?.defaultBase;
      if (from) {
        days.push({
          dayNumber: days.length + 1,
          date: leg.transfer.date,
          cityId: leg.cityId,
          cityName: leg.cityName,
          stops: [],
          segments: [{ from, to: base, minutes: leg.transfer.drive.minutes, kind: 'drive' }],
          assessment: null,
          editable: false,
        });
      }
    }

    for (const { plan, drive } of parts) {
      plan.days.forEach((day, index) => {
        const dayNumber = days.length + 1;
        const segments: MapSegment[] = [];
        if (drive && index === 0) {
          const from = findCity(drive.fromCityId)?.defaultBase;
          if (from) segments.push({ from, to: base, minutes: drive.drive.minutes, kind: 'drive' });
        }
        const stops: MapStop[] = [];
        let at: LatLng = base;
        let onRoad = 0;
        for (const item of day.items) {
          const place = item.kind === 'visit' ? city.places.find((candidate) => candidate.id === item.placeId) : undefined;
          const to: LatLng = place ?? base;
          segments.push({ from: at, to, minutes: item.travelMinutes, kind: 'local' });
          onRoad += item.travelMinutes;
          const stop: MapStop = { id: item.kind === 'visit' ? item.placeId : '~rest', name: item.kind === 'visit' ? item.name : 'Rest at base', rest: item.kind === 'rest', lat: to.lat, lng: to.lng, start: item.start, end: item.end, travelMinutes: item.travelMinutes };
          if (item.kind === 'visit') {
            stop.category = item.category;
            if (item.split) {
              const elsewhere = item.split.placeId ? city.places.find((candidate) => candidate.id === item.split?.placeId) : undefined;
              stop.split = {
                memberIds: item.split.memberIds,
                names: item.split.memberIds.map((id) => members.get(id) ?? id),
                activity: item.split.activity,
                ...(item.split.placeId ? { placeId: item.split.placeId } : {}),
                ...(elsewhere ? { at: { lat: elsewhere.lat, lng: elsewhere.lng, name: elsewhere.name } } : {}),
                why: item.split.why,
              };
            }
          }
          stops.push(stop);
          if (place && item.kind === 'visit') pin(place, item.name, 'activity', dayNumber, item.placeId);
          at = to;
        }
        const back = Math.max(0, day.travelMinutes - onRoad);
        if (back > 0) segments.push({ from: at, to: base, minutes: back, kind: 'local' });
        const branchStops = (day.branch?.stops ?? []).flatMap((own) => {
          const place = city.places.find((candidate) => candidate.id === own.placeId);
          return place ? [{ id: own.placeId, name: own.name, lat: place.lat, lng: place.lng, start: own.start, end: own.end }] : [];
        });
        const branch: MapBranch | undefined =
          day.branch && branchStops.length === day.branch.stops.length
            ? {
                memberIds: day.branch.memberIds,
                names: day.branch.memberIds.map((id) => members.get(id) ?? id),
                leaveStopId: day.branch.leaveAfter,
                rejoinStopId: day.branch.rejoinAt,
                stops: branchStops,
                arriveAtRejoin: day.branch.arriveAtRejoin,
                why: day.branch.why,
              }
            : undefined;
        days.push({ dayNumber, date: day.date, cityId: leg.cityId, cityName: leg.cityName, stops, segments, assessment: plan.assessment?.days[index] ?? null, editable: stops.length > 1, ...(branch ? { branch } : {}) });
      });
    }
  });

  return { members: [...members].map(([id, name]) => ({ id, name })), pins: [...pins.values()], days, basis: 'estimated' };
}
