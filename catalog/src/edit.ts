import { reorderDay, ReorderError, type Plan, type PlanDay } from '@raahgir/engine';
import { findCity } from './index';
import { currentVersion, impactOf, ReplanError, summarizePlan, type ItineraryHistory, type ItineraryVersion, type ReplanImpact } from './replan';
import type { MultiCityPlan } from './route';

/**
 * The traveller's own edits to a day. `previewReorder` works out what a new
 * order of the day's stops would do and changes nothing; `commitEdit` is the
 * only way it becomes part of the trip, as a new version, and only if the
 * itinerary has not moved on since the preview. Earlier versions stay as they were.
 */

export interface EditProposal {
  /** The version the preview was made against. */
  baseVersion: number;
  date: string;
  order: string[];
  /** The day as it would be, ready to show. */
  day: PlanDay;
  impact: ReplanImpact;
  /** What committing this edit would add to the history. */
  version: Omit<ItineraryVersion, 'version' | 'createdAt' | 'source'>;
}

function locate(plan: MultiCityPlan, date: string): { legIndex: number; arrival: boolean; dayIndex: number; plan: Plan } {
  for (const [legIndex, leg] of plan.legs.entries()) {
    for (const arrival of [true, false]) {
      const part = arrival ? leg.transfer?.plan : leg.plan;
      const dayIndex = part?.days.findIndex((day) => day.date === date) ?? -1;
      if (part && dayIndex >= 0) return { legIndex, arrival, dayIndex, plan: part };
    }
  }
  throw new ReplanError('That day is not in this itinerary.');
}

export function previewReorder(history: ItineraryHistory, date: string, order: string[]): EditProposal {
  const current = currentVersion(history);
  const found = locate(current.plan, date);
  const leg = current.plan.legs[found.legIndex]!;
  const city = findCity(leg.cityId);
  if (!city) throw new ReplanError('That city is no longer available.');

  let edited: Plan;
  try {
    edited = reorderDay(city, { ...current.request, cityId: city.id, base: city.defaultBase }, found.plan, found.dayIndex, order);
  } catch (error) {
    if (error instanceof ReorderError) throw new ReplanError(error.message);
    throw error;
  }

  const legs = current.plan.legs.map((entry, index) => {
    if (index !== found.legIndex) return entry;
    return found.arrival ? { ...entry, transfer: { ...entry.transfer!, plan: edited } } : { ...entry, plan: edited };
  });
  const plan: MultiCityPlan = { ...current.plan, legs };
  const summary = summarizePlan(plan, current.route, current.request);
  return {
    baseVersion: current.version,
    date,
    order,
    day: edited.days[found.dayIndex]!,
    impact: impactOf(current.summary, summary),
    version: { note: `Reordered stops on ${date}`, route: current.route, request: current.request, leaveAt: current.leaveAt, plan, summary },
  };
}

export function commitEdit(history: ItineraryHistory, proposal: EditProposal, createdAt: string): ItineraryHistory {
  const current = currentVersion(history);
  if (proposal.baseVersion !== current.version) throw new ReplanError('The itinerary changed after this preview was made. Reorder again.');
  return { versions: [...history.versions, { ...proposal.version, version: current.version + 1, createdAt, source: 'edit' }] };
}
