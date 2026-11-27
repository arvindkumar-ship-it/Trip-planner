import type { City } from '@raahgir/engine';
import { hours, place, trafficCurve } from './build';
import { crowdCurve } from './crowdProfiles';

/**
 * Sample catalogue for Kota, on the Chambal. Coordinates, timings, prices and
 * climate are approximate; verify each before production.
 */

export const kota: City = {
  id: 'kota',
  name: 'Kota',
  defaultBase: { name: 'Nayapura, near the Chambal Riverfront', lat: 25.183, lng: 75.84 },
  climate: {
    monthlyMinMaxC: [
      [11, 25], [14, 28], [19, 34], [25, 40], [30, 43], [30, 40],
      [27, 34], [25, 31], [25, 33], [22, 35], [16, 31], [12, 27],
    ],
  },
  traffic: trafficCurve(1.35),
  places: [
    place({
      id: 'chambal-riverfront', name: 'Chambal Riverfront', area: 'Nayapura', lat: 25.188, lng: 75.843, category: 'viewpoint',
      tags: ['architecture', 'photography', 'views', 'kids', 'culture-show'], hours: hours(['10:00', '22:00']),
      visit: { min: 60, typical: 90 }, ticketInr: 150, outdoor: 0.9, effort: 0.45, stepFree: true,
      crowd: crowdCurve('evening'),
      description: 'Kilometres of ghats, sculptures and fountains along the Chambal; the evening lights and fountain show are the draw.',
    }),
    place({
      id: 'kota-garh-palace', name: 'Kota Garh Palace and Rao Madho Singh Museum', area: 'Old City', lat: 25.1755, lng: 75.8433, category: 'palace',
      tags: ['history', 'crafts', 'architecture'], hours: hours(['10:00', '16:30']),
      visit: { min: 45, typical: 60 }, ticketInr: 100, outdoor: 0.3, effort: 0.35, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.4),
      description: 'River-facing palace with fine Kota-school murals, armoury and royal regalia.',
    }),
    place({
      id: 'kishore-sagar', name: 'Kishore Sagar and Jag Mandir', area: 'City centre', lat: 25.183, lng: 75.8505, category: 'viewpoint',
      tags: ['views', 'quiet', 'photography'], hours: hours(['06:00', '21:00']),
      visit: { min: 20, typical: 30 }, ticketInr: 0, outdoor: 1, effort: 0.15, stepFree: true,
      crowd: crowdCurve('viewpoint'),
      description: 'City lake with a red sandstone island palace in the middle.',
    }),
    place({
      id: 'seven-wonders', name: 'Seven Wonders Park', area: 'Kishore Sagar', lat: 25.18, lng: 75.853, category: 'nature',
      tags: ['kids', 'photography'], hours: hours(['10:00', '22:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 20, outdoor: 1, effort: 0.35, stepFree: true,
      crowd: crowdCurve('evening'),
      description: 'Replicas of the Taj Mahal, the Eiffel Tower and the other wonders by the lake; lit up at night.',
    }),
    place({
      id: 'chambal-garden', name: 'Chambal Garden', area: 'Amar Niwas', lat: 25.1585, lng: 75.834, category: 'nature',
      tags: ['nature', 'kids', 'quiet'], hours: hours(['10:00', '20:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 10, outdoor: 1, effort: 0.3, stepFree: true,
      crowd: crowdCurve('park'),
      description: 'Riverside garden with boat rides on the Chambal.',
    }),
    place({
      id: 'garadia-mahadev', name: 'Garadia Mahadev viewpoint', area: 'Daulatganj (25 km)', lat: 25.064, lng: 75.757, category: 'viewpoint',
      tags: ['views', 'nature', 'photography', 'spiritual'], hours: hours(['07:00', '18:30']),
      visit: { min: 40, typical: 60 }, ticketInr: 100, outdoor: 1, effort: 0.4, stepFree: false,
      crowd: crowdCurve('viewpoint').map((value) => value * 0.5),
      description: 'Shiva shrine on a cliff above a deep horseshoe bend of the Chambal gorge; the best view near Kota.',
    }),
    place({
      id: 'kota-kachori', name: 'Kota kachori stalls', area: 'City centre', lat: 25.183, lng: 75.842, category: 'food',
      tags: ['street-food'], hours: hours(['07:00', '22:00']),
      visit: { min: 30, typical: 40 }, ticketInr: 0, outdoor: 0.5, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Hing-spiced Kota kachori and poha from the city\'s famous stalls.',
    }),
    place({
      id: 'kota-restaurant', name: 'Restaurant near the riverfront', area: 'Nayapura', lat: 25.186, lng: 75.841, category: 'food',
      tags: ['quiet'], hours: hours(['12:00', '15:30'], ['19:00', '23:00']),
      visit: { min: 45, typical: 60 }, ticketInr: 0, outdoor: 0, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal').map((value) => value * 0.6), meal: { pureVeg: false },
      description: 'Air-conditioned family restaurants near the riverfront gates.',
    }),
    place({
      id: 'kota-thali', name: 'Vegetarian thali, Kota', area: 'City centre', lat: 25.179, lng: 75.848, category: 'food',
      tags: ['street-food'], hours: hours(['11:00', '15:30'], ['19:00', '22:30']),
      visit: { min: 40, typical: 50 }, ticketInr: 0, outdoor: 0, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Pure-vegetarian bhojanalayas near Kishore Sagar.',
    }),
  ],
};
