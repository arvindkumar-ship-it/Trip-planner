import type { City } from '@raahgir/engine';
import { hours, place, trafficCurve } from './build';
import { crowdCurve } from './crowdProfiles';

/**
 * Sample catalogue for Ranthambore (Sawai Madhopur). Safari shifts and
 * prices change by season; core zones close from about July to September.
 * Coordinates, timings, prices and climate are approximate; verify each on
 * the official booking portal before production.
 */

export const ranthambore: City = {
  id: 'ranthambore',
  name: 'Ranthambore (Sawai Madhopur)',
  defaultBase: { name: 'Ranthambore Road hotels', lat: 26.0213, lng: 76.395 },
  climate: {
    monthlyMinMaxC: [
      [8, 24], [11, 27], [17, 33], [23, 39], [28, 42], [29, 40],
      [27, 34], [25, 31], [24, 33], [20, 34], [14, 30], [9, 25],
    ],
  },
  traffic: trafficCurve(1.15),
  places: [
    place({
      id: 'ranthambore-safari', name: 'Ranthambore tiger safari', area: 'National Park', lat: 26.02, lng: 76.44, category: 'nature',
      tags: ['nature', 'adventure', 'photography', 'kids'], hours: hours(['06:30', '10:00'], ['14:30', '18:00']),
      visit: { min: 180, typical: 200 }, ticketInr: 1800, outdoor: 1, effort: 0.35, stepFree: false,
      crowd: crowdCurve('park'),
      description: 'Gypsy or canter safari in one of India\'s best tiger reserves; book a zone weeks ahead. Mornings are cold in winter.',
    }),
    place({
      id: 'ranthambore-fort', name: 'Ranthambore Fort', area: 'National Park', lat: 26.0186, lng: 76.4555, category: 'fort',
      tags: ['history', 'views', 'adventure', 'photography'], hours: hours(['06:00', '18:00']),
      visit: { min: 60, typical: 90 }, ticketInr: 25, outdoor: 0.9, effort: 0.75, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.6),
      description: 'UNESCO hill fort inside the tiger reserve, with lakes, ruined palaces and langurs; a long climb.',
    }),
    place({
      id: 'trinetra-ganesh', name: 'Trinetra Ganesh Temple', area: 'Ranthambore Fort', lat: 26.0205, lng: 76.4588, category: 'temple',
      tags: ['spiritual'], hours: hours(['06:00', '18:00']),
      visit: { min: 25, typical: 40 }, ticketInr: 0, outdoor: 0.6, effort: 0.6, stepFree: false,
      crowd: crowdCurve('temple'),
      description: 'Three-eyed Ganesh inside the fort, to whom families post wedding invitations; very busy on Wednesdays.',
    }),
    place({
      id: 'chamatkar-ji', name: 'Chamatkar Ji Jain Temple', area: 'Alanpur', lat: 26.019, lng: 76.36, category: 'temple',
      tags: ['spiritual', 'quiet'], hours: hours(['05:30', '20:00']),
      visit: { min: 20, typical: 30 }, ticketInr: 0, outdoor: 0.3, effort: 0.15, stepFree: true,
      crowd: crowdCurve('temple').map((value) => value * 0.5),
      description: 'Peaceful Jain temple in the town, known for a crystal idol of Adinath.',
    }),
    place({
      id: 'ranthambore-art-school', name: 'Ranthambore School of Art', area: 'Ranthambore Road', lat: 26.02, lng: 76.37, category: 'museum',
      tags: ['crafts', 'quiet', 'shopping'], hours: hours(['09:00', '19:00']),
      visit: { min: 25, typical: 40 }, ticketInr: 0, outdoor: 0.1, effort: 0.1, stepFree: true,
      crowd: crowdCurve('monument').map((value) => value * 0.3),
      description: 'Wildlife paintings by local artists, with part of every sale going to conservation.',
    }),
    place({
      id: 'dastkar-ranthambore', name: 'Dastkar Women\'s Craft Centre', area: 'Kutalpura', lat: 26.005, lng: 76.413, category: 'market',
      tags: ['crafts', 'shopping', 'quiet'], hours: hours(['10:00', '18:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 0.3, effort: 0.15, stepFree: true,
      crowd: crowdCurve('market').map((value) => value * 0.3),
      description: 'Block prints, embroidery and patchwork made by women from villages around the park.',
    }),
    place({
      id: 'surwal-lake', name: 'Surwal Lake', area: 'Surwal (10 km)', lat: 26.075, lng: 76.345, category: 'viewpoint',
      tags: ['nature', 'quiet', 'photography'], hours: hours(['06:00', '18:30']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 1, effort: 0.2, stepFree: false,
      crowd: crowdCurve('viewpoint').map((value) => value * 0.3),
      description: 'Seasonal lake with flamingos, cranes and storks in winter; good when safaris are full.',
    }),
    place({
      id: 'chauth-mata', name: 'Chauth Mata Temple', area: 'Chauth ka Barwara (25 km)', lat: 26.056, lng: 76.176, category: 'temple',
      tags: ['spiritual', 'views'], hours: hours(['05:00', '21:00']),
      visit: { min: 45, typical: 60 }, ticketInr: 0, outdoor: 0.8, effort: 0.85, stepFree: false,
      crowd: crowdCurve('temple'),
      description: 'Hilltop goddess temple reached by about 700 steps; packed on Karva Chauth.',
    }),
    place({
      id: 'ranthambore-hotel-lunch', name: 'Hotel lunch on Ranthambore Road', area: 'Ranthambore Road', lat: 26.0215, lng: 76.4, category: 'food',
      tags: ['quiet'], hours: hours(['11:00', '15:30'], ['19:00', '22:30']),
      visit: { min: 45, typical: 60 }, ticketInr: 0, outdoor: 0.3, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal').map((value) => value * 0.5), meal: { pureVeg: false },
      description: 'Resort buffets between the morning and afternoon safaris.',
    }),
    place({
      id: 'sawai-madhopur-thali', name: 'Thali in Sawai Madhopur', area: 'Town', lat: 26.017, lng: 76.353, category: 'food',
      tags: ['street-food'], hours: hours(['11:00', '15:30'], ['19:00', '22:30']),
      visit: { min: 40, typical: 50 }, ticketInr: 0, outdoor: 0, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Vegetarian bhojanalayas in the town and near the station.',
    }),
    place({
      id: 'park-gate-cafe', name: 'Café near the park gate', area: 'Ranthambore Road', lat: 26.019, lng: 76.43, category: 'food',
      tags: ['quiet'], hours: hours(['06:00', '19:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 0.4, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal').map((value) => value * 0.5), meal: { pureVeg: false },
      description: 'Tea, sandwiches and a shaded wait for those not on the safari.',
    }),
  ],
};
