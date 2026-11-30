import { parentPort } from 'node:worker_threads';
import { findCity, planPacingOptions, ReplanError, requestReplan, RouteError, type ItineraryHistory, type ReplanChange } from '@raahgir/catalog';
import { planTrip, withSearchEffort, type Depth, type TripRequest } from '@raahgir/engine';

/** Runs the CPU-heavy planner off the request thread. */

/**
 * Previews (the three pacing options, replan alternatives) are planned with a lighter search:
 * measured on Jaipur and Udaipur trips, 120 search rounds and 300 traffic simulations a day give
 * the same fit and the same number of visits as 300 and 1,000, about three times faster. That is
 * what keeps a small server (Render's free plan has a tenth of a CPU) inside a couple of minutes.
 */
const PREVIEW_EFFORT = { iterations: 120, simulations: 300 };

export type PlanWork =
  | { kind?: 'plan'; trip: TripRequest; depth: Depth }
  | { kind: 'options'; trip: TripRequest; cityIds: string[]; depth: Depth; keepAll?: boolean }
  | { kind: 'replan'; history: ItineraryHistory; change: ReplanChange; depth: Depth };

export type PlanJob = { id: number } & PlanWork;

parentPort!.on('message', (job: PlanJob) => {
  const { id } = job;
  try {
    if (job.kind === 'options') {
      parentPort!.postMessage({ id, result: withSearchEffort(job.depth === 'standard' ? PREVIEW_EFFORT : {}, () => planPacingOptions(job.trip, job.cityIds, job.depth, { keepAll: job.keepAll })) });
    } else if (job.kind === 'replan') {
      parentPort!.postMessage({ id, result: withSearchEffort(job.depth === 'standard' ? PREVIEW_EFFORT : {}, () => requestReplan(job.history, job.change, job.depth)) });
    } else {
      const city = findCity(job.trip.cityId);
      if (!city) throw new Error(`Unknown city ${job.trip.cityId}.`);
      parentPort!.postMessage({ id, plan: planTrip(city, job.trip, job.depth) });
    }
  } catch (error) {
    // Route and replan rules are written for the traveller, so they are passed on as they are.
    const forTraveller = error instanceof RouteError || error instanceof ReplanError;
    parentPort!.postMessage({ id, error: error instanceof Error ? error.message : String(error), forTraveller });
  }
});
