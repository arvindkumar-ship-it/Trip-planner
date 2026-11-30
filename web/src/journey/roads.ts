import { useEffect, useState } from 'react';
import { api, type LatLng, type RoadRoute } from '../api';

/**
 * Real roads for the lines on the map, asked of the server (OSRM or openrouteservice behind it)
 * one leg at a time and kept for the session. Until a leg's road arrives, or if routing is down,
 * the leg is drawn straight and labelled so.
 */

const cache = new Map<string, Promise<RoadRoute>>();
const legKey = (points: LatLng[], profile: string) => `${profile}:${points.map((point) => `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`).join(';')}`;

export function straight(points: LatLng[]): RoadRoute {
  return { coordinates: points.map((point) => [point.lng, point.lat]), km: 0, minutes: 0, basis: 'straight', source: 'none' };
}

export function roadOf(points: LatLng[], profile: 'driving' | 'walking' = 'driving'): Promise<RoadRoute> {
  const key = legKey(points, profile);
  let request = cache.get(key);
  if (!request) {
    request = api.route(points, profile);
    cache.set(key, request);
    request.catch(() => cache.delete(key));
  }
  return request;
}

/** One road per leg, in order; each is the straight line until its road is known. */
export function useRoads(legs: LatLng[][], profile: 'driving' | 'walking' = 'driving'): RoadRoute[] {
  const key = legs.map((leg) => legKey(leg, profile)).join('|');
  const [roads, setRoads] = useState<Map<string, RoadRoute>>(new Map());
  useEffect(() => {
    let live = true;
    for (const leg of legs) {
      if (leg.length < 2) continue;
      const id = legKey(leg, profile);
      roadOf(leg, profile).then(
        (road) => {
          if (live) setRoads((current) => (current.get(id) === road ? current : new Map(current).set(id, road)));
        },
        () => undefined,
      );
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return legs.map((leg) => roads.get(legKey(leg, profile)) ?? straight(leg));
}

/** The point a fraction (0..1) of the way along a road line, for moving people along it. */
export function along(coordinates: Array<[number, number]>, fraction: number): LatLng & { bearing: number } {
  if (coordinates.length === 0) return { lat: 0, lng: 0, bearing: 0 };
  if (coordinates.length === 1 || fraction <= 0) return { lng: coordinates[0]![0], lat: coordinates[0]![1], bearing: bearingOf(coordinates[0]!, coordinates[1] ?? coordinates[0]!) };
  const lengths: number[] = [];
  let total = 0;
  for (let index = 1; index < coordinates.length; index++) {
    const [ax, ay] = coordinates[index - 1]!;
    const [bx, by] = coordinates[index]!;
    const length = Math.hypot((bx - ax) * Math.cos((ay * Math.PI) / 180), by - ay);
    lengths.push(length);
    total += length;
  }
  let target = Math.min(1, fraction) * total;
  for (let index = 0; index < lengths.length; index++) {
    const length = lengths[index]!;
    if (target <= length || index === lengths.length - 1) {
      const t = length === 0 ? 0 : Math.min(1, target / length);
      const [ax, ay] = coordinates[index]!;
      const [bx, by] = coordinates[index + 1]!;
      return { lng: ax + (bx - ax) * t, lat: ay + (by - ay) * t, bearing: bearingOf([ax, ay], [bx, by]) };
    }
    target -= length;
  }
  const last = coordinates[coordinates.length - 1]!;
  return { lng: last[0], lat: last[1], bearing: 0 };
}

function bearingOf(a: [number, number], b: [number, number]): number {
  const dx = (b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180);
  const dy = b[1] - a[1];
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}
