import { useEffect, useState } from 'react';
import { api, type CitySummary, type DayWeather, type LatLng, type PlaceCard, type PlacePhoto } from '../api';
import type { DraftMember } from '../draft';

/* ------------------------------------------------------------------------------------------
 * Numbers and words
 * ---------------------------------------------------------------------------------------- */

const NUMERALS: Array<[number, string]> = [
  [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
];

/** Day numbers as the palace calendars wrote them: I, II, III… */
export function roman(value: number): string {
  let rest = Math.max(1, Math.floor(value));
  let out = '';
  for (const [amount, letters] of NUMERALS) {
    while (rest >= amount) {
      out += letters;
      rest -= amount;
    }
  }
  return out;
}

const ORDINALS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen'];
export const dayWord = (dayNumber: number) => `Day ${ORDINALS[dayNumber - 1] ?? dayNumber}`;

/** "Dadi, Papa and Riya". */
export function nameList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export const minutesOf = (clock: string) => {
  const [hours, minutes] = clock.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
};
export const clockOf = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(Math.round(minutes % 60)).padStart(2, '0')}`;

export function duration(minutes: number): string {
  const rounded = Math.max(0, Math.round(minutes));
  if (rounded < 60) return `${rounded} min`;
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export const rupees = (value: number) => `₹${Math.round(value).toLocaleString('en-IN')}`;
export const rupeesShort = (value: number) => (value >= 100_000 ? `₹${(value / 100_000).toFixed(1).replace(/\.0$/, '')} lakh` : value >= 1000 ? `₹${Math.round(value / 1000)}k` : rupees(value));

export function weekdayDate(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric' });
}
export function longDate(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
}
export function dateRange(start: string, days: number): string {
  const first = new Date(`${start}T00:00:00`);
  const last = new Date(first.getTime() + (days - 1) * 86_400_000);
  const sameMonth = first.getMonth() === last.getMonth();
  const month = (date: Date) => date.toLocaleDateString('en-IN', { month: 'long' });
  if (days <= 1) return `${first.getDate()} ${month(first)}`;
  return sameMonth ? `${first.getDate()} to ${last.getDate()} ${month(last)}` : `${first.getDate()} ${month(first)} to ${last.getDate()} ${month(last)}`;
}
export const addDays = (date: string, count: number) => new Date(Date.parse(`${date}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);

/** Today's date and the minutes past midnight in India, whatever the browser's own clock zone. */
export function indiaNow(): { date: string; minutes: number; weekday: number } {
  const ist = new Date(Date.now() + 5.5 * 3_600_000);
  return { date: ist.toISOString().slice(0, 10), minutes: ist.getUTCHours() * 60 + ist.getUTCMinutes(), weekday: ist.getUTCDay() };
}

/* ------------------------------------------------------------------------------------------
 * Places: open now, family fit, best hour
 * ---------------------------------------------------------------------------------------- */

export function openNow(place: PlaceCard): { open: boolean; text: string } {
  const now = indiaNow();
  if (place.closedOn.includes(now.weekday)) return { open: false, text: 'Closed today' };
  const window = place.windows.find((entry) => now.minutes >= entry.open && now.minutes < entry.close);
  if (window) return { open: true, text: `Open now, until ${clockOf(window.close)}` };
  const next = place.windows.find((entry) => entry.open > now.minutes);
  return { open: false, text: next ? `Opens at ${clockOf(next.open)}` : 'Closed for the day' };
}

/** The quietest hour, inside opening hours, by the typical crowd curve. */
export function quietHour(place: PlaceCard): string | null {
  let best: { hour: number; crowd: number } | null = null;
  for (const window of place.windows) {
    for (let hour = Math.ceil(window.open / 60); hour * 60 + 45 <= window.close; hour++) {
      const crowd = place.crowd[hour] ?? 1;
      if (!best || crowd < best.crowd) best = { hour, crowd };
    }
  }
  return best ? clockOf(best.hour * 60) : null;
}

export type Fit = 'easy' | 'some effort' | 'hard';

/** How a visit suits one traveller, from the place's effort and steps and the traveller's age and mobility. */
export function fitFor(place: PlaceCard, member: Pick<DraftMember, 'ageBand' | 'mobility' | 'heatTolerance'>): { fit: Fit; why: string } {
  if (member.mobility === 'wheelchair' && !place.stepFree) return { fit: 'hard', why: 'Steps or steep ramps a wheelchair cannot manage' };
  const load = place.effort + (member.ageBand === 'senior' ? 0.25 : member.ageBand === 'child' ? 0.1 : 0) + (member.mobility === 'limited' ? 0.25 : 0);
  const heat = place.outdoor > 0.6 && member.heatTolerance < 0.3;
  if (load >= 0.95) return { fit: 'hard', why: place.stepFree ? 'A long walk' : 'Many steps and ramps' };
  if (load >= 0.6 || heat) return { fit: 'some effort', why: heat ? 'Mostly in the open sun' : 'Some climbing; rest stops help' };
  return { fit: 'easy', why: place.stepFree ? 'Flat and easy' : 'Easy, with a few steps' };
}

export const isLandmark = (place: Pick<PlaceCard, 'popularity'>) => place.popularity >= 0.8;

/* ------------------------------------------------------------------------------------------
 * Data hooks: cities, photos, weather (each cached for the page's life)
 * ---------------------------------------------------------------------------------------- */

let citiesPromise: Promise<CitySummary[]> | null = null;
export function loadCities(): Promise<CitySummary[]> {
  citiesPromise ??= api.cities().catch((error) => {
    citiesPromise = null;
    throw error;
  });
  return citiesPromise;
}

export function useCities(): { cities: CitySummary[] | null; error: Error | null } {
  const [cities, setCities] = useState<CitySummary[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    let live = true;
    loadCities().then(
      (data) => live && setCities(data),
      (failure: Error) => live && setError(failure),
    );
    return () => {
      live = false;
    };
  }, []);
  return { cities, error };
}

export const placeIndex = (cities: CitySummary[]) => {
  const index = new Map<string, PlaceCard & { cityId: string; cityName: string }>();
  for (const city of cities) for (const place of city.places) index.set(place.id, { ...place, cityId: city.id, cityName: city.name });
  return index;
};

const photoCache = new Map<string, PlacePhoto | null>();
const photoWaiters = new Set<() => void>();
let pending = new Set<string>();
let flushTimer: number | null = null;

function flushPhotos(width: number) {
  const ids = [...pending];
  pending = new Set();
  flushTimer = null;
  for (let index = 0; index < ids.length; index += 30) {
    const batch = ids.slice(index, index + 30);
    api.photos(batch, width).then(
      ({ photos }) => {
        for (const id of batch) photoCache.set(id, photos.find((photo) => photo.placeId === id) ?? null);
        for (const wake of photoWaiters) wake();
      },
      () => {
        for (const id of batch) photoCache.set(id, null);
        for (const wake of photoWaiters) wake();
      },
    );
  }
}

/** Photos for places, fetched in batches and kept for the session. Missing photos are null, never a stand-in. */
export function usePhotos(ids: string[], width = 1200): Map<string, PlacePhoto | null> {
  const [, setTick] = useState(0);
  const key = ids.join(',');
  useEffect(() => {
    const wake = () => setTick((tick) => tick + 1);
    photoWaiters.add(wake);
    let asked = false;
    for (const id of ids) {
      if (!photoCache.has(id)) {
        pending.add(id);
        asked = true;
      }
    }
    if (asked && flushTimer === null) flushTimer = window.setTimeout(() => flushPhotos(width), 30);
    return () => {
      photoWaiters.delete(wake);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, width]);
  const out = new Map<string, PlacePhoto | null>();
  for (const id of ids) if (photoCache.has(id)) out.set(id, photoCache.get(id) ?? null);
  return out;
}

const weatherCache = new Map<string, Promise<DayWeather[]>>();
export function useWeather(point: LatLng | null, dates: string[], cityId?: string): DayWeather[] | null {
  const [days, setDays] = useState<DayWeather[] | null>(null);
  const key = point ? `${point.lat.toFixed(2)},${point.lng.toFixed(2)}:${dates.join(',')}` : '';
  useEffect(() => {
    if (!point || dates.length === 0) return;
    let live = true;
    let request = weatherCache.get(key);
    if (!request) {
      request = api.weather(point, dates, cityId).then((answer) => answer.days);
      weatherCache.set(key, request);
      request.catch(() => weatherCache.delete(key));
    }
    request.then(
      (answer) => live && setDays(answer),
      () => live && setDays(null),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return days;
}

/** "11° to 24°, clear" with the honest label: forecast or typical for the month. */
export function weatherLine(day: DayWeather | undefined): string | null {
  if (!day) return null;
  const sky = day.rainChance >= 50 ? 'rain likely' : day.summary.toLowerCase();
  return day.basis === 'forecast' ? `${day.minC}° to ${day.maxC}°, ${sky}` : `${day.minC}° to ${day.maxC}°, typical for the month`;
}

/* ------------------------------------------------------------------------------------------
 * Travellers on the map: one quiet colour each
 * ---------------------------------------------------------------------------------------- */

const MEMBER_INKS = ['#34507A', '#3E6B53', '#8A6E3C', '#84384C', '#2F6766', '#8A4A2A', '#5B4A7A', '#4A5A2A'];
export const memberInk = (index: number) => MEMBER_INKS[index % MEMBER_INKS.length]!;
export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');

/** Distance in km between two points (flat earth: fine within a state). */
export function km(a: LatLng, b: LatLng): number {
  const dLat = (a.lat - b.lat) * 111.32;
  const dLng = (a.lng - b.lng) * 111.32 * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot(dLat, dLng);
}
