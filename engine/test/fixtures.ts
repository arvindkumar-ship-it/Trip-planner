import { jaipur } from '../../catalog/src/jaipur';
import type { AgeBand, Member, Mobility, Pace, Tag, TripRequest } from '../src/model';
import { priorTaste } from '../src/taste';
import { toMinutes } from '../src/time';

export const city = jaipur;
export const places = new Map(city.places.map((place) => [place.id, place]));

interface MemberInput {
  id: string;
  ageBand: AgeBand;
  liked?: Tag[];
  mobility?: Mobility;
  pace?: Pace;
  heatTolerance?: number;
}

export function member({ id, ageBand, liked = [], mobility = 'full', pace = 'balanced', heatTolerance = 0.5 }: MemberInput): Member {
  return {
    id,
    name: id[0]!.toUpperCase() + id.slice(1),
    ageBand,
    mobility,
    pace,
    vegetarian: true,
    heatTolerance,
    crowdTolerance: 0.5,
    taste: priorTaste(ageBand, liked),
  };
}

export const family: Member[] = [
  member({ id: 'dadi', ageBand: 'senior', liked: ['spiritual', 'quiet'], mobility: 'limited', pace: 'relaxed', heatTolerance: 0.1 }),
  member({ id: 'papa', ageBand: 'adult', liked: ['history', 'architecture'] }),
  member({ id: 'mummy', ageBand: 'adult', liked: ['shopping', 'crafts', 'spiritual'] }),
  member({ id: 'riya', ageBand: 'teen', liked: ['photography', 'adventure'], heatTolerance: 0.7 }),
  member({ id: 'kabir', ageBand: 'child', liked: ['science', 'kids'] }),
];

export function trip(overrides: Partial<TripRequest> = {}): TripRequest {
  return {
    cityId: city.id,
    startDate: '2026-12-18',
    days: 2,
    dayStart: toMinutes('08:30'),
    dayEnd: toMinutes('21:00'),
    base: city.defaultBase,
    members: family,
    mustSee: ['amber-fort'],
    exclude: [],
    ...overrides,
  };
}
