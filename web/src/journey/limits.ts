import { useEffect, useState } from 'react';
import { api } from '../api';
import { useSession } from '../session';

/** The longest trip someone can preview before making an account (server: PREVIEW_MAX_DAYS). */
export const PREVIEW_DAYS = 7;

export interface DayLimits {
  /** Days this visitor can save as a trip: their plan's limit, or the free plan's for a visitor. */
  saveDays: number | null;
  /** Days this visitor can see routes for. */
  previewDays: number;
  planName: string | null;
  signedIn: boolean;
}

let freePlan: Promise<{ maxDays: number; name: string } | null> | null = null;

/**
 * How long a trip this visitor can plan and save, read from the real pricing, so the start page
 * can say it before anyone runs into it.
 */
export function useDayLimits(): DayLimits {
  const { session, state } = useSession();
  const [free, setFree] = useState<{ maxDays: number; name: string } | null>(null);
  useEffect(() => {
    if (session) return;
    freePlan ??= api.pricing().then(
      (catalog) => {
        const plan = catalog.plans.find((entry) => entry.id === 'free');
        return plan ? { maxDays: plan.limits.maxDays, name: plan.name } : null;
      },
      () => null,
    );
    let live = true;
    void freePlan.then((plan) => live && setFree(plan));
    return () => {
      live = false;
    };
  }, [session]);
  if (session) return { saveDays: session.entitlement.limits.maxDays, previewDays: session.entitlement.limits.maxDays, planName: session.entitlement.planName, signedIn: true };
  return { saveDays: free?.maxDays ?? null, previewDays: PREVIEW_DAYS, planName: free?.name ?? null, signedIn: state.status === 'signed-in' };
}
