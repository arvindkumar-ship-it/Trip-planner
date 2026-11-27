import type { City } from '@raahgir/engine';
import { hours, place, trafficCurve } from './build';
import { crowdCurve } from './crowdProfiles';

/**
 * Sample catalogue for Bundi, the town of stepwells and murals. Coordinates,
 * timings, prices and climate are approximate; verify each before production.
 */

export const bundi: City = {
  id: 'bundi',
  name: 'Bundi',
  defaultBase: { name: 'Old town, near Raniji ki Baori', lat: 25.4405, lng: 75.643 },
  climate: {
    monthlyMinMaxC: [
      [10, 25], [13, 28], [18, 34], [24, 40], [29, 43], [29, 40],
      [26, 34], [25, 31], [24, 33], [21, 35], [15, 31], [11, 27],
    ],
  },
  traffic: trafficCurve(1.15),
  places: [
    place({
      id: 'bundi-palace', name: 'Garh Palace and Chitrashala', area: 'Old town', lat: 25.4473, lng: 75.6403, category: 'palace',
      tags: ['history', 'crafts', 'architecture', 'photography'], hours: hours(['08:00', '17:00']),
      visit: { min: 60, typical: 90 }, ticketInr: 100, outdoor: 0.4, effort: 0.65, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.5),
      description: 'Hillside palace with elephant gates and the Chitrashala, a gallery of brilliant blue-green murals; a steep ramp up.',
    }),
    place({
      id: 'taragarh-bundi', name: 'Taragarh Fort, Bundi', area: 'Old town', lat: 25.4512, lng: 75.6396, category: 'fort',
      tags: ['history', 'views', 'adventure'], hours: hours(['08:00', '17:00']),
      visit: { min: 45, typical: 75 }, ticketInr: 50, outdoor: 0.9, effort: 0.85, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.4),
      description: 'Overgrown ridge-top fort above the palace with big views; hot, steep and full of monkeys, so carry a stick.',
    }),
    place({
      id: 'raniji-ki-baori', name: 'Raniji ki Baori', area: 'Old town', lat: 25.4421, lng: 75.6419, category: 'viewpoint',
      tags: ['architecture', 'photography', 'history'], hours: hours(['09:30', '17:00']),
      visit: { min: 20, typical: 30 }, ticketInr: 25, outdoor: 0.8, effort: 0.35, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.5),
      description: 'Queen\'s stepwell of 1699 with carved toranas, one of more than fifty in town.',
    }),
    place({
      id: 'dabhai-kund', name: 'Dabhai Kund', area: 'Old town', lat: 25.4388, lng: 75.6511, category: 'viewpoint',
      tags: ['architecture', 'photography', 'quiet'], hours: hours(['07:00', '19:00']),
      visit: { min: 15, typical: 25 }, ticketInr: 0, outdoor: 1, effort: 0.3, stepFree: false,
      crowd: crowdCurve('viewpoint').map((value) => value * 0.4),
      description: 'Deep geometric step tank, the largest in Bundi.',
    }),
    place({
      id: 'nawal-sagar', name: 'Nawal Sagar', area: 'Old town', lat: 25.447, lng: 75.638, category: 'viewpoint',
      tags: ['views', 'photography', 'quiet'], hours: hours(['06:00', '21:00']),
      visit: { min: 15, typical: 25 }, ticketInr: 0, outdoor: 1, effort: 0.15, stepFree: true,
      crowd: crowdCurve('viewpoint').map((value) => value * 0.5),
      description: 'Square lake below the palace with a half-submerged Varuna temple; lovely at dusk.',
    }),
    place({
      id: 'sukh-mahal', name: 'Sukh Mahal', area: 'Jait Sagar', lat: 25.4605, lng: 75.6385, category: 'palace',
      tags: ['history', 'quiet', 'views'], hours: hours(['09:30', '17:00']),
      visit: { min: 20, typical: 30 }, ticketInr: 25, outdoor: 0.6, effort: 0.2, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.3),
      description: 'Summer pavilion on Jait Sagar where Kipling is said to have begun Kim.',
    }),
    place({
      id: 'jait-sagar', name: 'Jait Sagar Lake', area: 'Jait Sagar', lat: 25.463, lng: 75.64, category: 'viewpoint',
      tags: ['nature', 'quiet', 'photography'], hours: hours(['06:00', '19:00']),
      visit: { min: 20, typical: 30 }, ticketInr: 0, outdoor: 1, effort: 0.15, stepFree: true,
      crowd: crowdCurve('viewpoint').map((value) => value * 0.3),
      description: 'Hill-ringed lake covered in lotus after the monsoon.',
    }),
    place({
      id: 'kshar-bagh', name: 'Kshar Bagh cenotaphs', area: 'Jait Sagar', lat: 25.4575, lng: 75.6335, category: 'viewpoint',
      tags: ['history', 'quiet', 'photography'], hours: hours(['09:30', '17:00']),
      visit: { min: 20, typical: 30 }, ticketInr: 25, outdoor: 0.9, effort: 0.25, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.3),
      description: 'Royal chhatris with carved elephant and horse friezes in a quiet garden.',
    }),
    place({
      id: 'chaurasi-khambon', name: 'Chaurasi Khambon ki Chhatri', area: 'Kota Road', lat: 25.4335, lng: 75.6545, category: 'viewpoint',
      tags: ['architecture', 'quiet', 'history'], hours: hours(['09:00', '17:00']),
      visit: { min: 15, typical: 25 }, ticketInr: 25, outdoor: 0.8, effort: 0.2, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.3),
      description: 'Cenotaph raised on 84 pillars in 1683, with carved animals on its platform.',
    }),
    place({
      id: 'bundi-bazaar', name: 'Bundi old bazaar', area: 'Old town', lat: 25.4415, lng: 75.6435, category: 'market',
      tags: ['shopping', 'street-food', 'photography'], hours: hours(['10:00', '21:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 0.8, effort: 0.35, stepFree: false,
      crowd: crowdCurve('market'),
      description: 'Blue-washed lanes of spice sellers and tailors between the stepwells and the palace.',
    }),
    place({
      id: 'bundi-rooftop', name: 'Rooftop café facing the palace', area: 'Old town', lat: 25.444, lng: 75.642, category: 'food',
      tags: ['views', 'quiet'], hours: hours(['08:00', '22:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 0, outdoor: 0.6, effort: 0.2, stepFree: false,
      crowd: crowdCurve('meal').map((value) => value * 0.5), meal: { pureVeg: false },
      description: 'Guesthouse rooftops with the lit palace in view; a good wait while others climb Taragarh.',
    }),
    place({
      id: 'bundi-thali', name: 'Thali in Bundi bazaar', area: 'Old town', lat: 25.4405, lng: 75.644, category: 'food',
      tags: ['street-food'], hours: hours(['11:00', '15:30'], ['19:00', '22:00']),
      visit: { min: 40, typical: 50 }, ticketInr: 0, outdoor: 0, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Simple vegetarian thali and kachori in the old market.',
    }),
  ],
};
