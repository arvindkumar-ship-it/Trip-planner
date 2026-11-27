import type { City } from '@raahgir/engine';
import { hours, place, trafficCurve } from './build';
import { crowdCurve } from './crowdProfiles';

/**
 * Sample catalogue for Alwar, Sariska Tiger Reserve and Bhangarh. Safari
 * shifts change by season and the reserve closes partly in the monsoon.
 * Coordinates, timings, prices and climate are approximate; verify each
 * before production.
 */

export const alwarSariska: City = {
  id: 'alwar-sariska',
  name: 'Alwar and Sariska',
  defaultBase: { name: 'Alwar, near Company Bagh', lat: 27.558, lng: 76.608 },
  climate: {
    monthlyMinMaxC: [
      [7, 22], [10, 26], [15, 32], [21, 38], [26, 41], [28, 40],
      [27, 35], [26, 33], [24, 33], [19, 33], [13, 29], [8, 24],
    ],
  },
  traffic: trafficCurve(1.3),
  places: [
    place({
      id: 'bala-quila', name: 'Bala Quila', area: 'Alwar', lat: 27.5713, lng: 76.5807, category: 'fort',
      tags: ['history', 'views', 'adventure', 'photography'], hours: hours(['10:00', '17:00']),
      visit: { min: 45, typical: 75 }, ticketInr: 0, outdoor: 0.9, effort: 0.6, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.4),
      description: 'Hilltop fort above Alwar inside the Bala Quila forest, reached by a winding road; views over the whole valley.',
    }),
    place({
      id: 'alwar-city-palace', name: 'City Palace and Government Museum', area: 'Alwar', lat: 27.562, lng: 76.6055, category: 'palace',
      tags: ['history', 'crafts', 'architecture'], hours: hours(['10:00', '17:00']),
      visit: { min: 45, typical: 60 }, ticketInr: 50, outdoor: 0.3, effort: 0.35, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.4),
      description: 'Rajput-Mughal palace, now offices, with a museum of miniatures, manuscripts and arms upstairs.',
    }),
    place({
      id: 'moosi-maharani-chhatri', name: 'Moosi Maharani ki Chhatri and Sagar', area: 'Alwar', lat: 27.5612, lng: 76.605, category: 'viewpoint',
      tags: ['architecture', 'photography', 'quiet'], hours: hours(['09:00', '18:00']),
      visit: { min: 20, typical: 30 }, ticketInr: 0, outdoor: 0.9, effort: 0.25, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.4),
      description: 'Marble and sandstone cenotaph with painted ceilings beside a tank of ghats, right behind the palace.',
    }),
    place({
      id: 'company-bagh', name: 'Company Bagh (Purjan Vihar)', area: 'Alwar', lat: 27.557, lng: 76.61, category: 'nature',
      tags: ['nature', 'kids', 'quiet'], hours: hours(['08:00', '20:00']),
      visit: { min: 25, typical: 40 }, ticketInr: 0, outdoor: 1, effort: 0.25, stepFree: true,
      crowd: crowdCurve('park'),
      description: 'Old royal garden with a fern house (Shimla) that stays cool in summer.',
    }),
    place({
      id: 'siliserh-lake', name: 'Siliserh Lake', area: 'Siliserh (13 km)', lat: 27.4865, lng: 76.54, category: 'viewpoint',
      tags: ['views', 'quiet', 'photography'], hours: hours(['08:00', '18:30']),
      visit: { min: 40, typical: 60 }, ticketInr: 0, outdoor: 0.9, effort: 0.2, stepFree: false,
      crowd: crowdCurve('viewpoint').map((value) => value * 0.6),
      description: 'Hill-ringed lake with a palace-turned-hotel on its bank; boating and a calm hour.',
    }),
    place({
      id: 'sariska-safari', name: 'Sariska tiger safari', area: 'Sariska (35 km)', lat: 27.321, lng: 76.425, category: 'nature',
      tags: ['nature', 'adventure', 'photography', 'kids'], hours: hours(['06:30', '10:00'], ['14:30', '18:00']),
      visit: { min: 180, typical: 200 }, ticketInr: 1500, outdoor: 1, effort: 0.35, stepFree: false,
      crowd: crowdCurve('park'),
      description: 'Gypsy safari in dry Aravalli forest with tigers, leopards and sambar; book a shift in advance.',
    }),
    place({
      id: 'neelkanth-temples', name: 'Neelkanth temple ruins', area: 'Sariska (50 km)', lat: 27.276, lng: 76.395, category: 'temple',
      tags: ['history', 'architecture', 'quiet', 'adventure'], hours: hours(['08:00', '17:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 0, outdoor: 0.9, effort: 0.5, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.2),
      description: 'Ninth-century carved temples on a plateau in the reserve, up a rough road; one still holds a Shiva lingam.',
    }),
    place({
      id: 'bhangarh-fort', name: 'Bhangarh Fort', area: 'Bhangarh (85 km)', lat: 27.0961, lng: 76.288, category: 'fort',
      tags: ['history', 'adventure', 'photography'], hours: hours(['06:00', '18:00']),
      visit: { min: 60, typical: 90 }, ticketInr: 50, outdoor: 0.9, effort: 0.6, stepFree: false,
      crowd: crowdCurve('monument'),
      description: 'Ruined seventeenth-century town of temples, havelis and a palace, famous for its ghost stories; no entry after sunset.',
    }),
    place({
      id: 'alwar-bazaar-thali', name: 'Thali and kalakand in Alwar bazaar', area: 'Alwar', lat: 27.558, lng: 76.607, category: 'food',
      tags: ['street-food'], hours: hours(['10:00', '15:30'], ['18:30', '22:00']),
      visit: { min: 40, typical: 50 }, ticketInr: 0, outdoor: 0.2, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Vegetarian thali, then Alwar\'s own milk cake from the old sweet shops near Hope Circus.',
    }),
    place({
      id: 'sariska-lunch', name: 'Lunch near the Sariska gate', area: 'Sariska (35 km)', lat: 27.32, lng: 76.43, category: 'food',
      tags: ['quiet'], hours: hours(['11:00', '15:30'], ['19:00', '22:00']),
      visit: { min: 45, typical: 60 }, ticketInr: 0, outdoor: 0.3, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal').map((value) => value * 0.5), meal: { pureVeg: false },
      description: 'Lodges and resorts on the Alwar–Jaipur road by the reserve gate.',
    }),
  ],
};
