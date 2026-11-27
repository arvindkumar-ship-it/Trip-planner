import type { City } from '@raahgir/engine';
import { hours, place, trafficCurve } from './build';
import { crowdCurve } from './crowdProfiles';

/**
 * Sample catalogue for Bharatpur and Deeg. Keoladeo is at its best for birds
 * from October to March. Coordinates, timings, prices and climate are
 * approximate; verify each before production.
 */

export const bharatpur: City = {
  id: 'bharatpur',
  name: 'Bharatpur',
  defaultBase: { name: 'Bird Sanctuary Road, near Keoladeo', lat: 27.207, lng: 77.497 },
  climate: {
    monthlyMinMaxC: [
      [7, 22], [10, 26], [15, 32], [21, 38], [26, 42], [28, 40],
      [27, 35], [26, 33], [25, 33], [20, 33], [13, 29], [8, 24],
    ],
  },
  traffic: trafficCurve(1.2),
  places: [
    place({
      id: 'keoladeo', name: 'Keoladeo National Park', area: 'Bird sanctuary', lat: 27.212, lng: 77.504, category: 'nature',
      tags: ['nature', 'photography', 'quiet', 'kids'], hours: hours(['06:00', '18:00']),
      visit: { min: 150, typical: 210 }, ticketInr: 100, outdoor: 1, effort: 0.35, stepFree: false,
      crowd: crowdCurve('park'),
      description: 'UNESCO wetland with painted storks, pelicans and hundreds of other species; tour it by cycle rickshaw with a trained guide.',
    }),
    place({
      id: 'lohagarh', name: 'Lohagarh Fort', area: 'Old City', lat: 27.2185, lng: 77.4895, category: 'fort',
      tags: ['history', 'quiet'], hours: hours(['09:00', '17:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 0.8, effort: 0.35, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.4),
      description: 'Iron fort of the Jat kings, with mud walls that withstood a British siege.',
    }),
    place({
      id: 'bharatpur-museum', name: 'Government Museum, Lohagarh', area: 'Old City', lat: 27.219, lng: 77.49, category: 'museum',
      tags: ['history', 'quiet'], hours: hours(['10:00', '16:30']),
      visit: { min: 30, typical: 45 }, ticketInr: 20, outdoor: 0.1, effort: 0.2, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.3),
      description: 'Sculpture, arms and royal objects in the old palace inside the fort.',
    }),
    place({
      id: 'ganga-mandir', name: 'Ganga Mandir', area: 'Old City', lat: 27.216, lng: 77.492, category: 'temple',
      tags: ['spiritual', 'architecture'], hours: hours(['06:00', '12:00'], ['16:00', '21:00']),
      visit: { min: 20, typical: 30 }, ticketInr: 0, outdoor: 0.3, effort: 0.2, stepFree: false,
      crowd: crowdCurve('temple'),
      description: 'Carved sandstone temple to the river goddess, built over ninety years.',
    }),
    place({
      id: 'laxman-mandir', name: 'Laxman Mandir', area: 'Old City', lat: 27.2165, lng: 77.4935, category: 'temple',
      tags: ['spiritual', 'architecture'], hours: hours(['06:00', '12:00'], ['16:00', '21:00']),
      visit: { min: 15, typical: 25 }, ticketInr: 0, outdoor: 0.3, effort: 0.2, stepFree: false,
      crowd: crowdCurve('temple').map((value) => value * 0.7),
      description: 'Pink stone temple to Lakshman, the family deity of the Bharatpur rulers.',
    }),
    place({
      id: 'deeg-palace', name: 'Deeg Palace and water gardens', area: 'Deeg (35 km)', lat: 27.471, lng: 77.329, category: 'palace',
      tags: ['history', 'architecture', 'photography', 'quiet'], hours: hours(['09:30', '17:30']), closedOn: [5],
      visit: { min: 45, typical: 75 }, ticketInr: 25, outdoor: 0.6, effort: 0.3, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.3),
      description: 'Jat summer palaces among Mughal-style gardens with hundreds of fountains, run on special days. Closed on Fridays.',
    }),
    place({
      id: 'bharatpur-thali', name: 'Thali in Bharatpur', area: 'Town', lat: 27.216, lng: 77.494, category: 'food',
      tags: ['street-food'], hours: hours(['11:00', '15:30'], ['19:00', '22:30']),
      visit: { min: 40, typical: 50 }, ticketInr: 0, outdoor: 0, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Vegetarian bhojanalayas in the town.',
    }),
    place({
      id: 'keoladeo-lunch', name: 'Hotel lunch near Keoladeo', area: 'Bird sanctuary', lat: 27.208, lng: 77.5, category: 'food',
      tags: ['quiet'], hours: hours(['11:00', '15:30'], ['19:00', '22:30']),
      visit: { min: 45, typical: 60 }, ticketInr: 0, outdoor: 0.3, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal').map((value) => value * 0.5), meal: { pureVeg: false },
      description: 'Lodges by the park gate with garden seating; a rest stop between bird rounds.',
    }),
  ],
};
