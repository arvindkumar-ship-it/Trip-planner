import type { City } from '@raahgir/engine';
import { hours, place, trafficCurve } from './build';
import { crowdCurve } from './crowdProfiles';

/**
 * Sample catalogue for Mount Abu, Rajasthan's only hill station (about
 * 1,200 m), so it is far cooler than the plains. Coordinates, timings, prices
 * and climate are approximate; verify each before production.
 */

export const mountAbu: City = {
  id: 'mount-abu',
  name: 'Mount Abu',
  defaultBase: { name: 'Nakki Lake market', lat: 24.5935, lng: 72.7085 },
  climate: {
    monthlyMinMaxC: [
      [7, 20], [9, 23], [14, 27], [18, 31], [21, 33], [21, 30],
      [19, 25], [18, 24], [18, 26], [17, 28], [12, 25], [9, 22],
    ],
  },
  traffic: trafficCurve(1.3),
  places: [
    place({
      id: 'dilwara-temples', name: 'Dilwara Jain Temples', area: 'Dilwara', lat: 24.6093, lng: 72.723, category: 'temple',
      tags: ['architecture', 'spiritual', 'quiet', 'history'], hours: hours(['12:00', '18:00']),
      visit: { min: 45, typical: 75 }, ticketInr: 0, outdoor: 0.2, effort: 0.3, stepFree: false,
      crowd: crowdCurve('monument'),
      description: 'Marble carving of almost unreal delicacy, eleventh to thirteenth century; visitors from noon, no phones or cameras.',
    }),
    place({
      id: 'nakki-lake', name: 'Nakki Lake', area: 'Town centre', lat: 24.593, lng: 72.7065, category: 'viewpoint',
      tags: ['views', 'kids', 'quiet', 'photography'], hours: hours(['07:00', '21:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 0, outdoor: 1, effort: 0.2, stepFree: true,
      crowd: crowdCurve('viewpoint'),
      description: 'Hill lake ringed by rocks and gardens; pedal and shikara boats, and a flat walk around the shore.',
    }),
    place({
      id: 'toad-rock', name: 'Toad Rock', area: 'Nakki Lake', lat: 24.5945, lng: 72.7055, category: 'viewpoint',
      tags: ['views', 'adventure', 'photography'], hours: hours(['07:00', '19:00']),
      visit: { min: 20, typical: 30 }, ticketInr: 0, outdoor: 1, effort: 0.55, stepFree: false,
      crowd: crowdCurve('viewpoint').map((value) => value * 0.6),
      description: 'Short scramble from the lake to a boulder shaped like a toad, looking over the water.',
    }),
    place({
      id: 'sunset-point', name: 'Sunset Point', area: 'Sunset Point Road', lat: 24.5865, lng: 72.698, category: 'viewpoint',
      tags: ['views', 'photography'], hours: hours(['06:00', '20:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 1, effort: 0.35, stepFree: false,
      crowd: crowdCurve('viewpoint'),
      description: 'The famous sunset over the plains, about a kilometre\'s walk from the road; very busy at dusk.',
    }),
    place({
      id: 'honeymoon-point', name: 'Honeymoon Point (Andra Point)', area: 'Ganesh Road', lat: 24.5975, lng: 72.7015, category: 'viewpoint',
      tags: ['views', 'quiet', 'photography'], hours: hours(['06:00', '20:00']),
      visit: { min: 20, typical: 30 }, ticketInr: 0, outdoor: 1, effort: 0.3, stepFree: false,
      crowd: crowdCurve('viewpoint').map((value) => value * 0.6),
      description: 'Quieter evening viewpoint over the valley, near the Ganesh temple.',
    }),
    place({
      id: 'om-shanti-bhawan', name: 'Brahma Kumaris Universal Peace Hall', area: 'Om Shanti Bhawan', lat: 24.5965, lng: 72.713, category: 'temple',
      tags: ['spiritual', 'quiet'], hours: hours(['08:00', '18:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 0.2, effort: 0.15, stepFree: true,
      crowd: crowdCurve('temple').map((value) => value * 0.5),
      description: 'Headquarters of the Brahma Kumaris, with a guided introduction to meditation in a large hall.',
    }),
    place({
      id: 'arbuda-devi', name: 'Arbuda Devi (Adhar Devi) Temple', area: 'Dilwara Road', lat: 24.604, lng: 72.715, category: 'temple',
      tags: ['spiritual', 'views', 'adventure'], hours: hours(['05:00', '20:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 0, outdoor: 0.8, effort: 0.8, stepFree: false,
      crowd: crowdCurve('temple'),
      description: 'Cave temple of the goddess the mountain is named for, reached by about 350 steps.',
    }),
    place({
      id: 'trevors-tank', name: 'Trevor\'s Tank', area: 'Guru Shikhar Road', lat: 24.623, lng: 72.74, category: 'nature',
      tags: ['nature', 'quiet', 'photography'], hours: hours(['09:00', '17:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 50, outdoor: 1, effort: 0.35, stepFree: false,
      crowd: crowdCurve('park').map((value) => value * 0.4),
      description: 'Small reservoir in the wildlife sanctuary with birds, mugger crocodiles and forest walks.',
    }),
    place({
      id: 'peace-park', name: 'Brahma Kumaris Peace Park', area: 'Guru Shikhar Road', lat: 24.637, lng: 72.763, category: 'nature',
      tags: ['nature', 'quiet', 'spiritual', 'kids'], hours: hours(['08:00', '12:00'], ['14:00', '18:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 0.9, effort: 0.3, stepFree: true,
      crowd: crowdCurve('park').map((value) => value * 0.6),
      description: 'Landscaped gardens between two peaks, with a short film and swings for children.',
    }),
    place({
      id: 'achalgarh', name: 'Achalgarh Fort and Achaleshwar Mahadev', area: 'Achalgarh (11 km)', lat: 24.628, lng: 72.779, category: 'fort',
      tags: ['history', 'spiritual', 'views'], hours: hours(['06:00', '19:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 0, outdoor: 0.8, effort: 0.6, stepFree: false,
      crowd: crowdCurve('temple').map((value) => value * 0.6),
      description: 'Shiva temple said to hold the god\'s toe print, below the ruins of a Mewar fort with a steep path up.',
    }),
    place({
      id: 'guru-shikhar', name: 'Guru Shikhar', area: 'Guru Shikhar (15 km)', lat: 24.6493, lng: 72.7787, category: 'viewpoint',
      tags: ['views', 'spiritual', 'adventure', 'photography'], hours: hours(['07:00', '19:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 0, outdoor: 1, effort: 0.6, stepFree: false,
      crowd: crowdCurve('viewpoint'),
      description: 'Highest point of the Aravallis (1,722 m), with a Dattatreya shrine and a big bell, about 300 steps up.',
    }),
    place({
      id: 'nakki-market', name: 'Nakki Lake market', area: 'Town centre', lat: 24.5937, lng: 72.709, category: 'market',
      tags: ['shopping', 'street-food', 'kids'], hours: hours(['10:00', '22:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 0, outdoor: 0.8, effort: 0.3, stepFree: true,
      crowd: crowdCurve('market'),
      description: 'Woollens, handicrafts and snack stalls on the lake road; busy every evening in season.',
    }),
    place({
      id: 'nakki-thali', name: 'Gujarati-Rajasthani thali by Nakki Lake', area: 'Town centre', lat: 24.5938, lng: 72.71, category: 'food',
      tags: ['street-food'], hours: hours(['11:00', '15:30'], ['19:00', '22:30']),
      visit: { min: 40, typical: 50 }, ticketInr: 0, outdoor: 0, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Pure-vegetarian thali halls on the lake road, catering to Gujarati families.',
    }),
    place({
      id: 'dilwara-bhojanshala', name: 'Dilwara Jain bhojanshala', area: 'Dilwara', lat: 24.6088, lng: 72.7225, category: 'food',
      tags: ['quiet'], hours: hours(['11:00', '14:30']),
      visit: { min: 40, typical: 50 }, ticketInr: 0, outdoor: 0.1, effort: 0.05, stepFree: false,
      crowd: crowdCurve('meal').map((value) => value * 0.6), meal: { pureVeg: true },
      description: 'Simple Jain lunch (no onion or garlic) by the temples, before they open at noon.',
    }),
    place({
      id: 'abu-hotel-cafe', name: 'Hotel café on Sunset Point Road', area: 'Sunset Point Road', lat: 24.5895, lng: 72.703, category: 'food',
      tags: ['quiet', 'views'], hours: hours(['08:00', '22:30']),
      visit: { min: 45, typical: 60 }, ticketInr: 0, outdoor: 0.4, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal').map((value) => value * 0.5), meal: { pureVeg: false },
      description: 'Heritage-hotel cafés with garden seating; somewhere calm for those skipping a climb.',
    }),
  ],
};
