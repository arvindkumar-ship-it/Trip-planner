import type { Tag } from '@raahgir/engine';
import { loadDraft, saveDraft, type DraftMember, type DraftTrip } from '../draft';

/**
 * The composing flow (start, places, routes) edits one draft kept in this browser, the same
 * draft the rest of the app uses, so signing up half-way through loses nothing.
 */

export interface Feel {
  id: string;
  title: string;
  caption: string;
  /** A place whose photo stands for the feeling. */
  photoPlaceId: string;
  tags: Tag[];
}

export const FEELS: Feel[] = [
  { id: 'forts', title: 'Forts and palaces', caption: 'ramparts and mirror halls', photoPlaceId: 'amber-fort', tags: ['history', 'architecture'] },
  { id: 'lakes', title: 'Lakes and quiet', caption: 'the palace from the water', photoPlaceId: 'pichola-boat', tags: ['quiet', 'views', 'nature'] },
  { id: 'temples', title: 'Temples and ghats', caption: 'evening aarti on the water', photoPlaceId: 'pushkar-ghats', tags: ['spiritual'] },
  { id: 'bazaars', title: 'Bazaars and food', caption: 'bandhej, silver and kachori', photoPlaceId: 'johari-bazaar', tags: ['shopping', 'street-food', 'crafts'] },
  { id: 'desert', title: 'Desert and wildlife', caption: 'dunes, camels and tigers', photoPlaceId: 'sam-dunes', tags: ['adventure', 'nature'] },
  { id: 'stories', title: 'Folk nights', caption: 'puppets, dance and stories', photoPlaceId: 'chokhi-dhani', tags: ['culture-show', 'kids'] },
];

/** The feelings a draft already has, read back from what every traveller likes. */
export function feelsOf(draft: DraftTrip): string[] {
  return FEELS.filter((feel) => draft.members.length > 0 && draft.members.every((member) => feel.tags.some((tag) => member.feelings[tag] === 'like'))).map((feel) => feel.id);
}

/** A feeling chosen on the start page becomes a "like" for each traveller, unless they said they dislike it. */
export function withFeels(draft: DraftTrip, feelIds: string[]): DraftTrip {
  const liked = new Set(FEELS.filter((feel) => feelIds.includes(feel.id)).flatMap((feel) => feel.tags));
  const all = new Set(FEELS.flatMap((feel) => feel.tags));
  return {
    ...draft,
    members: draft.members.map((member): DraftMember => {
      const feelings = { ...member.feelings };
      for (const tag of all) {
        if (feelings[tag] === 'dislike') continue;
        if (liked.has(tag)) feelings[tag] = 'like';
        else delete feelings[tag];
      }
      return { ...member, feelings };
    }),
  };
}

/**
 * Where a family coming from `origin` first arrives in Rajasthan. A Rajasthan city starts there;
 * from the north and east the gateway is Jaipur, from Gujarat and the west it is Udaipur.
 */
const GATEWAYS: Array<[RegExp, string]> = [
  [/jaipur/i, 'jaipur'],
  [/udaipur/i, 'udaipur'],
  [/jodhpur/i, 'jodhpur'],
  [/jaisalmer/i, 'jaisalmer'],
  [/ajmer|pushkar/i, 'pushkar-ajmer'],
  [/abu/i, 'mount-abu'],
  [/bikaner/i, 'bikaner'],
  [/chittor/i, 'chittorgarh'],
  [/sawai|ranthambore/i, 'ranthambore'],
  [/bundi/i, 'bundi'],
  [/kota/i, 'kota'],
  [/bharatpur|agra|mathura/i, 'bharatpur'],
  [/alwar|sariska/i, 'alwar-sariska'],
  [/jhunjhunu|mandawa|sikar|churu/i, 'shekhawati'],
  [/ahmedabad|vadodara|baroda|surat|mumbai|bombay|pune|rajkot|indore|gujarat/i, 'udaipur'],
];

export function gatewayOf(origin: string | undefined): string {
  if (!origin) return 'jaipur';
  for (const [pattern, cityId] of GATEWAYS) if (pattern.test(origin)) return cityId;
  return 'jaipur';
}

export const ORIGINS = ['Delhi', 'Mumbai', 'Ahmedabad', 'Bengaluru', 'Kolkata', 'Lucknow', 'Chandigarh', 'Pune', 'Hyderabad', 'Jaipur', 'Udaipur', 'Jodhpur'];

export const BUDGET_TEXT: Record<'simple' | 'comfortable' | 'luxury', { title: string; hint: string }> = {
  simple: { title: 'Simple', hint: 'Clean, well-reviewed stays' },
  comfortable: { title: 'Comfortable', hint: 'Good hotels, a car of your own' },
  luxury: { title: 'Luxury', hint: 'Heritage palaces and havelis' },
};

export function readDraft(): DraftTrip {
  const draft = loadDraft();
  return { ...draft, budget: draft.budget ?? 'comfortable' };
}

export const writeDraft = saveDraft;

/** After signup, the app finishes what the anonymous visitor started: this is the pace they chose. */
export const PENDING_PACE_KEY = 'raahgir.compose.pace';

/**
 * Routes are planned only for a trip the visitor composed in this tab (Start, then Places). Opening
 * /plan/routes from a pasted link or an old tab must not plan, or save, whatever draft happens to be
 * left in this browser.
 */
const COMPOSED_KEY = 'raahgir.compose.ready';
export function markComposed(draft: DraftTrip): void {
  try {
    sessionStorage.setItem(COMPOSED_KEY, JSON.stringify(draft));
  } catch {
    // Without session storage the routes page sends the visitor back to the start.
  }
}
export function isComposed(draft: DraftTrip): boolean {
  try {
    return sessionStorage.getItem(COMPOSED_KEY) === JSON.stringify(draft);
  } catch {
    return false;
  }
}
export function clearComposed(): void {
  try {
    sessionStorage.removeItem(COMPOSED_KEY);
  } catch {
    // Nothing to clear.
  }
}
/** A pace chosen before signup is honoured only for a little while, and only once. */
const PENDING_PACE_MS = 2 * 60 * 60 * 1000;

export function rememberPendingPace(pace: string): void {
  localStorage.setItem(PENDING_PACE_KEY, JSON.stringify({ pace, at: Date.now() }));
}

/** Reads and forgets the pace chosen before signup, so it can never surprise a later trip. */
export function takePendingPace(): string | null {
  const saved = localStorage.getItem(PENDING_PACE_KEY);
  localStorage.removeItem(PENDING_PACE_KEY);
  if (!saved) return null;
  try {
    const { pace, at } = JSON.parse(saved) as { pace?: string; at?: number };
    return pace && at && Date.now() - at < PENDING_PACE_MS ? pace : null;
  } catch {
    return null;
  }
}
