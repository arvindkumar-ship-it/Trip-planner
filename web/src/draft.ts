import type { AgeBand, Comparison, Depth, Mobility, Pace, Tag } from '@raahgir/engine';

/** What the person is filling in, before it becomes a plan request. */

export type TagFeeling = 'like' | 'dislike';

export interface DraftMember {
  key: string;
  name: string;
  ageBand: AgeBand;
  mobility: Mobility;
  pace: Pace;
  vegetarian: boolean;
  heatTolerance: number;
  crowdTolerance: number;
  feelings: Partial<Record<Tag, TagFeeling>>;
  comparisons: Comparison[];
  /** This traveller's own must-see places (absent in drafts saved before per-person lists). */
  mustSee?: string[];
}

export interface DraftTrip {
  cityId: string;
  startDate: string;
  days: number;
  dayStart: string;
  dayEnd: string;
  /** Places that are a must for the whole group; each traveller also has their own list. */
  mustSee: string[];
  exclude: string[];
  depth: Depth;
  members: DraftMember[];
  /** Where the family starts from, as typed ("Delhi"). */
  origin?: string;
  budget?: 'simple' | 'comfortable' | 'luxury';
  /** Cities in the order the family would like them; absent lets Raahgir choose from the must-sees. */
  cityIds?: string[];
}

const PRESETS: Record<AgeBand, Omit<DraftMember, 'key' | 'name' | 'ageBand' | 'feelings' | 'comparisons'>> = {
  senior: { mobility: 'limited', pace: 'relaxed', vegetarian: true, heatTolerance: 0.15, crowdTolerance: 0.3 },
  adult: { mobility: 'full', pace: 'balanced', vegetarian: true, heatTolerance: 0.5, crowdTolerance: 0.5 },
  teen: { mobility: 'full', pace: 'packed', vegetarian: true, heatTolerance: 0.7, crowdTolerance: 0.7 },
  child: { mobility: 'full', pace: 'balanced', vegetarian: true, heatTolerance: 0.5, crowdTolerance: 0.5 },
};

const DEFAULT_NAMES: Record<AgeBand, string> = { senior: 'Grandparent', adult: 'Adult', teen: 'Teenager', child: 'Child' };

let counter = 0;

export function newMember(ageBand: AgeBand, existing: DraftMember[]): DraftMember {
  const sameAge = existing.filter((member) => member.ageBand === ageBand).length;
  return {
    key: `member-${Date.now()}-${counter++}`,
    name: sameAge === 0 ? DEFAULT_NAMES[ageBand] : `${DEFAULT_NAMES[ageBand]} ${sameAge + 1}`,
    ageBand,
    ...PRESETS[ageBand],
    feelings: {},
    comparisons: [],
    mustSee: [],
  };
}

export function initialDraft(): DraftTrip {
  const members: DraftMember[] = [];
  for (const ageBand of ['senior', 'adult', 'adult', 'child'] as const) members.push(newMember(ageBand, members));
  return {
    cityId: 'jaipur',
    startDate: nextFriday(),
    days: 2,
    dayStart: '08:30',
    dayEnd: '21:00',
    mustSee: [],
    exclude: [],
    depth: 'standard',
    members,
  };
}

export function likedTags(member: DraftMember): Tag[] {
  return (Object.keys(member.feelings) as Tag[]).filter((tag) => member.feelings[tag] === 'like');
}

export function dislikedTags(member: DraftMember): Tag[] {
  return (Object.keys(member.feelings) as Tag[]).filter((tag) => member.feelings[tag] === 'dislike');
}

function nextFriday(): string {
  const date = new Date();
  date.setDate(date.getDate() + ((5 - date.getDay() + 7) % 7 || 7));
  return date.toISOString().slice(0, 10);
}

// The draft is kept in this browser so a refresh does not lose the family's details.
const STORAGE_KEY = 'raahgir.draft.v1';

export function loadDraft(): DraftTrip {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? (JSON.parse(saved) as DraftTrip) : initialDraft();
  } catch {
    return initialDraft();
  }
}

export function saveDraft(draft: DraftTrip): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Storage can be full or disabled; the draft simply is not remembered.
  }
}
