import type { Random } from './random';
import { hourOf } from './time';
import { isPlaceStop, simulateDay, type ScheduleContext, type Stop } from './schedule';

/**
 * Monte Carlo check of a day against Indian traffic: every leg gets a random
 * delay (log-normal, wider at rush hour), the day is replayed with the same
 * skip rules the family would follow, and we count what survives.
 */

export interface DayRobustness {
  samples: number;
  /** Share of simulated days in which every planned stop happened. */
  allStopsProbability: number;
  returnP50: number;
  returnP90: number;
  /** The stop most often lost to delays, if any is lost in more than 5% of runs. */
  fragileStop?: { placeId: string; lossRate: number };
}

const BASE_SPREAD = 0.2;
const RUSH_SPREAD = 0.25;
const FRAGILE_THRESHOLD = 0.05;

export function simulateRobustness(route: Stop[], context: ScheduleContext, samples: number, random: Random): DayRobustness {
  const returns: number[] = [];
  const losses = new Map<string, number>();
  let complete = 0;

  for (let run = 0; run < samples; run++) {
    const day = simulateDay(route, { ...context, delay: (departAt) => sampleDelay(context, departAt, random) });
    const lost = day.stops.filter((stop) => stop.status !== 'ok');
    if (lost.length === 0) complete++;
    for (const { stop } of lost) if (isPlaceStop(stop)) losses.set(stop.placeId, (losses.get(stop.placeId) ?? 0) + 1);
    returns.push(day.returnAt);
  }

  returns.sort((a, b) => a - b);
  const [placeId, count] = [...losses].sort((a, b) => b[1] - a[1])[0] ?? [];
  const lossRate = count ? count / samples : 0;

  return {
    samples,
    allStopsProbability: complete / samples,
    returnP50: percentile(returns, 0.5),
    returnP90: percentile(returns, 0.9),
    fragileStop: placeId && lossRate > FRAGILE_THRESHOLD ? { placeId, lossRate } : undefined,
  };
}

/** Log-normal with mean 1: most legs run about as expected, a few run very late. */
function sampleDelay(context: ScheduleContext, departAt: number, random: Random): number {
  const congestion = context.city.traffic[hourOf(departAt)] ?? 1;
  const sigma = BASE_SPREAD + RUSH_SPREAD * Math.max(0, congestion - 1);
  return Math.exp(sigma * random.normal() - (sigma * sigma) / 2);
}

function percentile(sorted: number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
}
