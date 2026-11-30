import type { City, Place } from '@raahgir/engine';
import { alwarSariska } from './alwarSariska';
import { bharatpur } from './bharatpur';
import { bikaner } from './bikaner';
import { bundi } from './bundi';
import { chittorgarh } from './chittorgarh';
import { jaipur } from './jaipur';
import { jaisalmer } from './jaisalmer';
import { jodhpur } from './jodhpur';
import { kota } from './kota';
import { mountAbu } from './mountAbu';
import { pushkarAjmer } from './pushkarAjmer';
import { ranthambore } from './ranthambore';
import { shekhawati } from './shekhawati';
import { udaipur } from './udaipur';

export { GUIDES, guideOf, PHOTO_FILES, POPULARITY, type PlaceGuide } from './guides';
export { DIRECT_ROADS, driveText, intercityLeg, type IntercityLeg } from './intercity';
export {
  CLASSIC_CIRCUIT,
  COST_RATES,
  planPacingOptions,
  type FatigueLevel,
  type PacingId,
  type PacingOption,
} from './options';
export { commitEdit, previewReorder, type EditProposal } from './edit';
export { itineraryMap, type ItineraryMap, type LatLng, type MapDay, type MapPin, type MapSegment, type MapSplit, type MapStop } from './map';
export {
  approveReplan,
  impactOf,
  currentVersion,
  rejectReplan,
  ReplanError,
  requestReplan,
  restoreVersion,
  startHistory,
  summarizePlan,
  type ItineraryHistory,
  type ItineraryVersion,
  type PlanSummary,
  type ReplanAlternative,
  type ReplanChange,
  type ReplanImpact,
  type ReplanProposal,
} from './replan';
export {
  checkRoute,
  evenRoute,
  LONG_TRANSFER_MINUTES,
  maxBases,
  MIN_NIGHTS_PER_BASE,
  planMultiCity,
  RouteError,
  tripDays,
  type MultiCityPlan,
  type RouteBase,
  type RouteIssue,
  type RouteLeg,
  type Transfer,
} from './route';

/**
 * Every city Raahgir plans, in the order the city picker shows them: Jaipur
 * first (the default draft city), then Rajasthan's main circuits.
 */
export const cities: City[] = [
  jaipur,
  udaipur,
  jodhpur,
  jaisalmer,
  pushkarAjmer,
  mountAbu,
  bikaner,
  chittorgarh,
  ranthambore,
  bundi,
  kota,
  bharatpur,
  alwarSariska,
  shekhawati,
];

export function findCity(id: string): City | undefined {
  return cities.find((city) => city.id === id);
}

/**
 * Every place in every city, by id. Place ids are unique across the whole
 * catalogue (the catalogue test checks this), so a "this or that" answer a
 * traveller gave while planning Jaipur still informs their taste in Udaipur.
 */
export const allPlaces: Map<string, Place> = new Map(cities.flatMap((city) => city.places).map((place) => [place.id, place]));
