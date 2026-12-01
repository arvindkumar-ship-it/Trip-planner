import type { Category, Depth } from './model';
import type { DayRobustness } from './robustness';
import type { SearchStats } from './search';

/** The planner's answer, shaped for display. Clock times are "HH:MM". */

export interface PlanSplit {
  memberIds: string[];
  activity: string;
  placeId?: string;
  why: string;
}

export interface PlanVisit {
  kind: 'visit';
  placeId: string;
  name: string;
  area: string;
  category: Category;
  start: string;
  end: string;
  travelMinutes: number;
  temperatureC: number;
  crowdPercent: number;
  ticketInr: number;
  reasons: string[];
  /** Experience score per member for this slot, roughly 0..10. */
  scores: Record<string, number>;
  split?: PlanSplit;
}

export interface PlanRest {
  kind: 'rest';
  start: string;
  end: string;
  travelMinutes: number;
  reasons: string[];
}

/** Part of the family on a route of its own: they leave after one stop and meet the others at a later one. */
export interface PlanBranch {
  memberIds: string[];
  /** The stop after which they leave, and the stop where everyone meets again. */
  leaveAfter: string;
  rejoinAt: string;
  /** Stops of the day the subgroup does not go to. */
  skipped: string[];
  stops: Array<{ placeId: string; name: string; start: string; end: string; travelMinutes: number }>;
  /** When the subgroup reaches the meeting stop, and the cab minutes to get there. */
  arriveAtRejoin: string;
  travelToRejoin: number;
  why: string;
}

export interface PlanDay {
  date: string;
  weekday: string;
  items: Array<PlanVisit | PlanRest>;
  /** A subgroup's own route for part of the day, if the plan has one. */
  branch?: PlanBranch;
  leaveAt: string;
  returnAt: string;
  travelMinutes: number;
  ticketsInrPerPerson: number;
  robustness: Omit<DayRobustness, 'returnP50' | 'returnP90'> & { returnP50: string; returnP90: string };
}

export type FatigueLevel = 'low' | 'medium' | 'high';

/** A day that asks too much of the group. Numbers only: the words are written where they are shown. */
export type DayFlag = { kind: 'travel'; minutes: number; limit: number } | { kind: 'activities'; stops: number; limit: number };

export interface DayAssessment {
  fatigue: FatigueLevel;
  /** Fatigue points behind the level (see assess.ts). */
  score: number;
  flags: DayFlag[];
}

/** Read-only judgement of a finished plan, one entry per day. Absent on plans saved before it existed. */
export interface PlanAssessment {
  days: DayAssessment[];
}

export interface MemberSummary {
  memberId: string;
  name: string;
  /** Average experience across the trip, 0..100. */
  fit: number;
  lowestEnergyPercent: number;
  highlights: string[];
}

export interface Plan {
  cityId: string;
  startDate: string;
  depth: Depth;
  days: PlanDay[];
  members: MemberSummary[];
  mustSeeMissing: string[];
  search: SearchStats & { simulations: number };
  assessment?: PlanAssessment;
}
