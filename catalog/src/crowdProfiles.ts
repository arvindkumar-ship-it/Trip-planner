/**
 * Modelled hourly crowd curves (0 = empty, 1 = packed) by kind of place.
 * These are shapes, not measurements: replace them per place with observed
 * footfall when it is available.
 */

type Profile = 'monument' | 'temple' | 'market' | 'meal' | 'evening' | 'park' | 'viewpoint';

const bump = (hour: number, peak: number, width: number) => Math.exp(-((hour - peak) ** 2) / (2 * width * width));

const SHAPES: Record<Profile, (hour: number) => number> = {
  monument: (h) => 0.15 + 0.75 * bump(h, 12, 2.2),
  temple: (h) => 0.2 + 0.65 * bump(h, 7.5, 1.2) + 0.7 * bump(h, 19, 1.3),
  market: (h) => 0.15 + 0.35 * bump(h, 13, 2) + 0.75 * bump(h, 19.5, 1.8),
  meal: (h) => 0.1 + 0.7 * bump(h, 13.3, 1) + 0.8 * bump(h, 20.5, 1.2),
  evening: (h) => 0.1 + 0.85 * bump(h, 20, 1.5),
  park: (h) => 0.15 + 0.4 * bump(h, 8, 1.5) + 0.55 * bump(h, 17.5, 1.5),
  viewpoint: (h) => 0.15 + 0.4 * bump(h, 11, 2) + 0.8 * bump(h, 18, 1.2),
};

export function crowdCurve(profile: Profile): number[] {
  return Array.from({ length: 24 }, (_, hour) => Math.min(1, Math.round(SHAPES[profile](hour + 0.5) * 100) / 100));
}
