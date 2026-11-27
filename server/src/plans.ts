/**
 * What each plan includes and what it costs. One source of truth: the pricing
 * page, the quota checks and the checkout all read this.
 *
 * Pricing logic: a family plans 2–4 trips a year, so Explorer is generous
 * enough to plan a real trip for free (that is the acquisition loop) and Yatri
 * is priced below one cab-hour in Jaipur. Deep search costs ~5× the CPU of a
 * standard plan, so it is metered separately and sold as packs for people who
 * travel once a year and will not subscribe. Agencies pay for seats, volume,
 * API access and their own brand on shared itineraries.
 */

export type PlanId = 'free' | 'yatri' | 'agency';
export type BillingInterval = 'month' | 'year';

export interface PlanLimits {
  standardPlansPerMonth: number;
  deepPlansPerMonth: number;
  maxDays: number;
  maxTravellers: number;
  seats: number;
  savedTravellers: number;
  concurrentPlans: number;
  apiAccess: boolean;
  branding: boolean;
  calendarExport: boolean;
}

export interface PlanDefinition {
  id: PlanId;
  name: string;
  tagline: string;
  pricePaise: Record<BillingInterval, number>;
  limits: PlanLimits;
  features: string[];
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  free: {
    id: 'free',
    name: 'Explorer',
    tagline: 'Plan your next family trip, free.',
    pricePaise: { month: 0, year: 0 },
    limits: {
      standardPlansPerMonth: 8,
      deepPlansPerMonth: 0,
      maxDays: 3,
      maxTravellers: 8,
      seats: 1,
      savedTravellers: 8,
      concurrentPlans: 1,
      apiAccess: false,
      branding: false,
      calendarExport: false,
    },
    features: ['8 plans a month', 'Trips up to 3 days', 'Up to 8 travellers', 'Saved family profiles', 'Share links for the family WhatsApp group'],
  },
  yatri: {
    id: 'yatri',
    name: 'Yatri',
    tagline: 'For families who travel often.',
    pricePaise: { month: 29_900, year: 2_49_900 },
    limits: {
      standardPlansPerMonth: 80,
      deepPlansPerMonth: 20,
      maxDays: 5,
      maxTravellers: 12,
      seats: 3,
      savedTravellers: 40,
      concurrentPlans: 2,
      apiAccess: false,
      branding: false,
      calendarExport: true,
    },
    features: ['80 plans a month', '20 deep plans (5× more search)', 'Trips up to 5 days, 12 travellers', '3 family members can edit', 'Calendar export for every phone', 'Plan history and comparisons'],
  },
  agency: {
    id: 'agency',
    name: 'Agency',
    tagline: 'For travel agents and tour operators.',
    pricePaise: { month: 2_99_900, year: 29_99_000 },
    limits: {
      standardPlansPerMonth: 1000,
      deepPlansPerMonth: 250,
      maxDays: 5,
      maxTravellers: 12,
      seats: 15,
      savedTravellers: 5000,
      concurrentPlans: 6,
      apiAccess: true,
      branding: true,
      calendarExport: true,
    },
    features: ['1,000 plans and 250 deep plans a month', '15 seats with roles', 'Your agency name on shared itineraries', 'Client names on every trip', 'REST API with keys', 'Audit log'],
  },
};

export const PLAN_ORDER: PlanId[] = ['free', 'yatri', 'agency'];

/** A one-off purchase for people who will not subscribe: deep plans that never expire. */
export const DEEP_PACK = { id: 'deep-pack', name: 'Trip pass', credits: 5, pricePaise: 9_900 } as const;

export type ProductId = `plan:${Exclude<PlanId, 'free'>}:${BillingInterval}` | typeof DEEP_PACK.id;

export interface Product {
  id: ProductId;
  label: string;
  amountPaise: number;
}

export function productOf(id: string): Product | null {
  if (id === DEEP_PACK.id) return { id: DEEP_PACK.id, label: `${DEEP_PACK.name}: ${DEEP_PACK.credits} deep plans`, amountPaise: DEEP_PACK.pricePaise };
  const match = /^plan:(yatri|agency):(month|year)$/.exec(id);
  if (!match) return null;
  const plan = PLANS[match[1] as PlanId];
  const interval = match[2] as BillingInterval;
  return { id: id as ProductId, label: `${plan.name}, 1 ${interval}`, amountPaise: plan.pricePaise[interval] };
}

export function publicCatalog() {
  return {
    plans: PLAN_ORDER.map((id) => PLANS[id]),
    deepPack: DEEP_PACK,
  };
}
