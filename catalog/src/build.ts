import type { Place, Tag, Weekday } from '@raahgir/engine';
import { toMinutes } from '@raahgir/engine';
import { POPULARITY } from './guides';

/**
 * Small helpers shared by every city file, so each catalogue entry reads as
 * data: opening windows as clock strings, closures as weekdays (0 = Sunday).
 */

export const hours = (...windows: Array<[string, string]>) => windows.map(([open, close]) => ({ open: toMinutes(open), close: toMinutes(close) }));

export interface PlaceInput extends Omit<Place, 'hours' | 'closedOn' | 'tags'> {
  hours: ReturnType<typeof hours>;
  tags: Tag[];
  closedOn?: Weekday[];
}

/** A catalogue place. Landmarks get their popularity weight (guides.ts) here, so every way of loading a city has it. */
export const place = ({ closedOn = [], ...input }: PlaceInput): Place => {
  const popularity = input.popularity ?? POPULARITY[input.id];
  return { ...input, closedOn, ...(popularity === undefined ? {} : { popularity }) };
};

/**
 * Hourly road congestion for a city, from free flow (1) at night to `peak`
 * in the evening rush. Smaller towns get a lower peak; the shape (school and
 * office run in the morning, a longer evening rush) is the same everywhere.
 */
export function trafficCurve(peak: number): number[] {
  const shape = [
    0, 0, 0, 0, 0, 0, 0.08, 0.23, 0.54, 0.85, 0.77, 0.54,
    0.46, 0.46, 0.46, 0.54, 0.69, 0.92, 1, 0.85, 0.54, 0.31, 0.15, 0,
  ];
  return shape.map((share) => Math.round((1 + (peak - 1) * share) * 100) / 100);
}
