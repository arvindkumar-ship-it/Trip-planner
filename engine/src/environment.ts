import type { City, Place } from './model';
import { hourOf } from './time';

/**
 * The physical world the plan runs in: distances, traffic, heat and crowds.
 * Each function is a model with stated assumptions, kept small so it can be
 * replaced by measured data (maps APIs, weather forecasts, footfall feeds).
 */

const EARTH_RADIUS_KM = 6371;
/** Indian city roads are rarely straight: road distance ≈ 1.35 × straight-line distance. */
const ROAD_FACTOR = 1.35;
const FREE_FLOW_KMH = 26;
/** Finding the cab or auto, parking, walking to the gate. */
const TRANSFER_OVERHEAD_MIN = 8;
const WALKABLE_KM = 0.4;
const WALKING_KMH = 4;
/**
 * Beyond this straight-line distance a leg leaves town: the rest runs on a
 * highway (Sam dunes from Jaisalmer, Kumbhalgarh from Udaipur), which is
 * straighter and faster and does not follow the city's rush hours.
 */
const TOWN_RADIUS_KM = 12;
const HIGHWAY_ROAD_FACTOR = 1.25;
const HIGHWAY_KMH = 55;

export interface Point {
  lat: number;
  lng: number;
}

const RADIANS = Math.PI / 180;
const DISTANCES = new WeakMap<Point, WeakMap<Point, number>>();

export function distanceKm(a: Point, b: Point): number {
  // Places and bases are the same objects throughout a plan, and the search asks for the same pairs again and again.
  let fromA = DISTANCES.get(a);
  const known = fromA?.get(b);
  if (known !== undefined) return known;
  const dLat = (b.lat - a.lat) * RADIANS;
  const dLng = (b.lng - a.lng) * RADIANS;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RADIANS) * Math.cos(b.lat * RADIANS) * Math.sin(dLng / 2) ** 2;
  const distance = 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
  if (!fromA) {
    fromA = new WeakMap();
    DISTANCES.set(a, fromA);
  }
  fromA.set(b, distance);
  return distance;
}

/**
 * Door-to-door minutes leaving at `departAt`. `delayFactor` scales the
 * driving part: 1 for the expected time, sampled values in simulation.
 */
export function travelMinutes(city: City, from: Point, to: Point, departAt: number, delayFactor = 1): number {
  const straight = distanceKm(from, to);
  if (straight < 0.05) return 0;
  if (straight <= WALKABLE_KM) return Math.ceil((straight * ROAD_FACTOR * 60) / WALKING_KMH);

  const congestion = city.traffic[hourOf(departAt)] ?? 1;
  const townKm = Math.min(straight, TOWN_RADIUS_KM) * ROAD_FACTOR;
  const highwayKm = Math.max(0, straight - TOWN_RADIUS_KM) * HIGHWAY_ROAD_FACTOR;
  const hours = (townKm / FREE_FLOW_KMH) * congestion + highwayKm / HIGHWAY_KMH;
  return Math.ceil(TRANSFER_OVERHEAD_MIN + hours * 60 * delayFactor);
}

/**
 * Air temperature at a time of day for a month: a sinusoid between the
 * typical minimum at 06:00 and maximum at 15:00.
 */
export function temperatureC(city: City, month: number, minutes: number): number {
  const [low, high] = city.climate.monthlyMinMaxC[month] ?? [20, 30];
  const COOLEST_HOUR = 6;
  const WARMING_HOURS = 9; // 06:00 -> 15:00
  const COOLING_HOURS = 15; // 15:00 -> 06:00

  const sinceCoolest = (minutes / 60 - COOLEST_HOUR + 24) % 24;
  const shape =
    sinceCoolest <= WARMING_HOURS
      ? (1 - Math.cos((Math.PI * sinceCoolest) / WARMING_HOURS)) / 2
      : (1 + Math.cos((Math.PI * (sinceCoolest - WARMING_HOURS)) / COOLING_HOURS)) / 2;
  return low + (high - low) * shape;
}

export function crowdAt(place: Place, minutes: number): number {
  return place.crowd[hourOf(minutes)] ?? 0.5;
}

/** The window the place is open in at `minutes`, or the next one that day. */
export function windowFor(place: Place, minutes: number) {
  return place.hours.find((window) => minutes < window.close);
}
