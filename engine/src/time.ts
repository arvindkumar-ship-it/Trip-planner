import type { Weekday } from './model';

/** "09:30" -> 570 */
export function toMinutes(clock: string): number {
  const [hours, minutes] = clock.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

/** 570 -> "09:30" */
export function toClock(minutes: number): string {
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60) % 24;
  return `${String(hours).padStart(2, '0')}:${String(rounded % 60).padStart(2, '0')}`;
}

export function hourOf(minutes: number): number {
  return Math.min(23, Math.max(0, Math.floor(minutes / 60)));
}

export function addDays(date: string, days: number): string {
  const time = Date.parse(`${date}T00:00:00Z`) + days * 86_400_000;
  return new Date(time).toISOString().slice(0, 10);
}

export function weekdayOf(date: string): Weekday {
  return new Date(`${date}T00:00:00Z`).getUTCDay() as Weekday;
}

export function monthOf(date: string): number {
  return Number(date.slice(5, 7)) - 1;
}

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
