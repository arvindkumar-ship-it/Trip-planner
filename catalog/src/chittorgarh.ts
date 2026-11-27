import type { City } from '@raahgir/engine';
import { hours, place, trafficCurve } from './build';
import { crowdCurve } from './crowdProfiles';

/**
 * Sample catalogue for Chittorgarh. The fort is a 700-acre plateau, so each
 * monument inside it is its own stop (one ticket covers them). Coordinates,
 * timings, prices and climate are approximate; verify each before production.
 */

export const chittorgarh: City = {
  id: 'chittorgarh',
  name: 'Chittorgarh',
  defaultBase: { name: 'Chittorgarh town, below the fort', lat: 24.889, lng: 74.626 },
  climate: {
    monthlyMinMaxC: [
      [9, 25], [12, 28], [17, 34], [23, 39], [27, 42], [27, 38],
      [25, 32], [24, 30], [23, 32], [20, 34], [14, 30], [10, 26],
    ],
  },
  traffic: trafficCurve(1.25),
  places: [
    place({
      id: 'vijay-stambh', name: 'Vijay Stambh', area: 'Chittorgarh Fort', lat: 24.8857, lng: 74.6455, category: 'fort',
      tags: ['history', 'architecture', 'photography'], hours: hours(['09:30', '17:30']),
      visit: { min: 25, typical: 40 }, ticketInr: 40, outdoor: 0.9, effort: 0.35, stepFree: false,
      crowd: crowdCurve('monument'),
      description: 'Nine-storey Tower of Victory of 1448, carved inside and out with Hindu deities.',
    }),
    place({
      id: 'rana-kumbha-palace', name: 'Rana Kumbha Palace', area: 'Chittorgarh Fort', lat: 24.8894, lng: 74.6462, category: 'palace',
      tags: ['history', 'architecture'], hours: hours(['09:30', '17:30']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 0.8, effort: 0.45, stepFree: false,
      crowd: crowdCurve('monument'),
      description: 'Ruined palace where Udai Singh was born and Panna Dhai saved him; the light and sound show is held here.',
    }),
    place({
      id: 'padmini-palace', name: 'Padmini Palace', area: 'Chittorgarh Fort', lat: 24.879, lng: 74.6476, category: 'palace',
      tags: ['history', 'quiet', 'photography'], hours: hours(['09:30', '17:30']),
      visit: { min: 20, typical: 30 }, ticketInr: 0, outdoor: 0.9, effort: 0.25, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.8),
      description: 'Water pavilion tied to the legend of Rani Padmini and Alauddin Khilji.',
    }),
    place({
      id: 'kirti-stambh', name: 'Kirti Stambh', area: 'Chittorgarh Fort', lat: 24.8944, lng: 74.65, category: 'viewpoint',
      tags: ['history', 'architecture', 'quiet'], hours: hours(['09:30', '17:30']),
      visit: { min: 15, typical: 25 }, ticketInr: 0, outdoor: 0.9, effort: 0.25, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.4),
      description: 'Twelfth-century Jain Tower of Fame at the quiet east edge of the fort.',
    }),
    place({
      id: 'gaumukh-kund', name: 'Gaumukh Kund', area: 'Chittorgarh Fort', lat: 24.8838, lng: 74.6449, category: 'nature',
      tags: ['nature', 'spiritual', 'quiet'], hours: hours(['09:30', '17:30']),
      visit: { min: 20, typical: 30 }, ticketInr: 0, outdoor: 0.9, effort: 0.5, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.6),
      description: 'Spring-fed tank on the cliff edge, fed through a cow-mouth spout; steps down to the water.',
    }),
    place({
      id: 'meera-temple', name: 'Meera and Kumbh Shyam Temples', area: 'Chittorgarh Fort', lat: 24.8864, lng: 74.646, category: 'temple',
      tags: ['spiritual', 'history', 'architecture'], hours: hours(['06:00', '19:00']),
      visit: { min: 20, typical: 30 }, ticketInr: 0, outdoor: 0.4, effort: 0.2, stepFree: false,
      crowd: crowdCurve('temple'),
      description: 'Where Meerabai worshipped Krishna; a calm stop beside Vijay Stambh.',
    }),
    place({
      id: 'kalika-mata', name: 'Kalika Mata Temple', area: 'Chittorgarh Fort', lat: 24.8815, lng: 74.646, category: 'temple',
      tags: ['spiritual', 'history'], hours: hours(['05:00', '21:00']),
      visit: { min: 15, typical: 25 }, ticketInr: 0, outdoor: 0.4, effort: 0.2, stepFree: false,
      crowd: crowdCurve('temple'),
      description: 'Eighth-century sun temple later rededicated to Kali, near Padmini Palace.',
    }),
    place({
      id: 'fateh-prakash', name: 'Fateh Prakash Palace Museum', area: 'Chittorgarh Fort', lat: 24.8888, lng: 74.6455, category: 'museum',
      tags: ['history', 'crafts', 'quiet'], hours: hours(['10:00', '17:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 20, outdoor: 0.1, effort: 0.2, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.4),
      description: 'Early twentieth-century palace with sculpture, arms and Mewar paintings; a shaded break.',
    }),
    place({
      id: 'chittor-light-sound', name: 'Chittorgarh light and sound show', area: 'Chittorgarh Fort', lat: 24.8896, lng: 74.6463, category: 'experience',
      tags: ['culture-show', 'history'], hours: hours(['18:30', '20:00']),
      visit: { min: 55, typical: 60 }, ticketInr: 100, outdoor: 1, effort: 0.1, stepFree: false,
      crowd: crowdCurve('evening'),
      description: 'The story of the three jauhars told on the walls of Kumbha Palace; times change with the season.',
    }),
    place({
      id: 'sanwariya-seth', name: 'Sanwaliya Seth Temple', area: 'Mandaphia (40 km)', lat: 24.695, lng: 74.666, category: 'temple',
      tags: ['spiritual', 'architecture'], hours: hours(['05:30', '12:00'], ['14:30', '21:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 0, outdoor: 0.4, effort: 0.3, stepFree: true,
      crowd: crowdCurve('temple').map((value) => Math.min(1, value * 1.15)),
      description: 'Hugely popular Krishna temple of traders and farmers; very crowded at the monthly offering count.',
    }),
    place({
      id: 'chittor-thali', name: 'Thali in Chittorgarh town', area: 'Town', lat: 24.889, lng: 74.627, category: 'food',
      tags: ['street-food'], hours: hours(['11:00', '15:30'], ['19:00', '22:30']),
      visit: { min: 40, typical: 50 }, ticketInr: 0, outdoor: 0, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Vegetarian bhojanalayas near the bus stand and the fort road.',
    }),
    place({
      id: 'fort-snack-stalls', name: 'Snack stalls by Vijay Stambh', area: 'Chittorgarh Fort', lat: 24.886, lng: 74.645, category: 'food',
      tags: ['street-food', 'quiet'], hours: hours(['09:30', '17:30']),
      visit: { min: 30, typical: 40 }, ticketInr: 0, outdoor: 0.7, effort: 0.05, stepFree: false,
      crowd: crowdCurve('meal').map((value) => value * 0.5), meal: { pureVeg: true },
      description: 'Chai, kachori and shade inside the fort; the only food on the plateau.',
    }),
    place({
      id: 'chittor-hotel-dining', name: 'Hotel restaurant, Chittorgarh', area: 'Town', lat: 24.885, lng: 74.622, category: 'food',
      tags: ['quiet'], hours: hours(['12:00', '15:30'], ['19:00', '23:00']),
      visit: { min: 45, typical: 60 }, ticketInr: 0, outdoor: 0, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal').map((value) => value * 0.5), meal: { pureVeg: false },
      description: 'Air-conditioned hotel dining room with North Indian and Rajasthani food.',
    }),
  ],
};
