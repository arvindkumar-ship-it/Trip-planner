import { parentPort } from 'node:worker_threads';
import { findCity } from '@raahgir/catalog';
import { planTrip, type Depth, type TripRequest } from '@raahgir/engine';

/** Runs the CPU-heavy planner off the request thread. */

export interface PlanJob {
  id: number;
  trip: TripRequest;
  depth: Depth;
}

parentPort!.on('message', ({ id, trip, depth }: PlanJob) => {
  try {
    const city = findCity(trip.cityId);
    if (!city) throw new Error(`Unknown city ${trip.cityId}.`);
    parentPort!.postMessage({ id, plan: planTrip(city, trip, depth) });
  } catch (error) {
    parentPort!.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
});
