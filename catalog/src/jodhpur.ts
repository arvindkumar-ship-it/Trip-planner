import type { City } from '@raahgir/engine';
import { hours, place, trafficCurve } from './build';
import { crowdCurve } from './crowdProfiles';

/**
 * Sample catalogue for Jodhpur, with Osian and the Bishnoi villages as day
 * trips. Coordinates, timings, prices and climate are approximate; verify
 * each against the official source before production.
 */

export const jodhpur: City = {
  id: 'jodhpur',
  name: 'Jodhpur',
  defaultBase: { name: 'Clock Tower, old city', lat: 26.295, lng: 73.024 },
  climate: {
    monthlyMinMaxC: [
      [9, 25], [12, 28], [17, 34], [22, 39], [27, 42], [28, 40],
      [27, 36], [25, 33], [24, 35], [20, 36], [14, 31], [10, 27],
    ],
  },
  traffic: trafficCurve(1.45),
  places: [
    place({
      id: 'mehrangarh', name: 'Mehrangarh Fort', area: 'Old City', lat: 26.2979, lng: 73.0187, category: 'fort',
      tags: ['history', 'architecture', 'views', 'photography', 'crafts'], hours: hours(['09:00', '17:00']),
      visit: { min: 90, typical: 150 }, ticketInr: 200, outdoor: 0.6, effort: 0.6, stepFree: false,
      crowd: crowdCurve('monument'),
      description: 'Sheer-walled fort on a rock above the blue city, with superb palace galleries and a lift for part of the climb.',
    }),
    place({
      id: 'chamunda-mata', name: 'Chamunda Mata Temple, Mehrangarh', area: 'Old City', lat: 26.2963, lng: 73.0176, category: 'temple',
      tags: ['spiritual', 'views'], hours: hours(['09:00', '17:00']),
      visit: { min: 15, typical: 25 }, ticketInr: 0, outdoor: 0.6, effort: 0.3, stepFree: false,
      crowd: crowdCurve('temple'),
      description: 'The Rathores\' family goddess at the southern tip of the fort, with a view over the blue houses.',
    }),
    place({
      id: 'flying-fox', name: 'Flying Fox zipline, Mehrangarh', area: 'Old City', lat: 26.2995, lng: 73.017, category: 'experience',
      tags: ['adventure', 'views'], hours: hours(['09:00', '16:30']),
      visit: { min: 60, typical: 90 }, ticketInr: 1800, outdoor: 1, effort: 0.6, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.4),
      description: 'Six ziplines across the fort walls and lakes; minimum age and weight limits apply.',
    }),
    place({
      id: 'jaswant-thada', name: 'Jaswant Thada', area: 'Old City', lat: 26.3044, lng: 73.0227, category: 'viewpoint',
      tags: ['architecture', 'quiet', 'photography', 'history'], hours: hours(['09:00', '17:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 30, outdoor: 0.7, effort: 0.3, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.6),
      description: 'Translucent white marble cenotaph by a small lake, with a view back to Mehrangarh.',
    }),
    place({
      id: 'rao-jodha-park', name: 'Rao Jodha Desert Rock Park', area: 'Old City', lat: 26.301, lng: 73.0161, category: 'nature',
      tags: ['nature', 'quiet', 'adventure'], hours: hours(['08:00', '17:30']),
      visit: { min: 45, typical: 75 }, ticketInr: 100, outdoor: 1, effort: 0.6, stepFree: false,
      crowd: crowdCurve('park').map((value) => value * 0.5),
      description: 'Restored desert ecology on volcanic rock below the fort, with short marked trails; go early.',
    }),
    place({
      id: 'umaid-bhawan', name: 'Umaid Bhawan Palace Museum', area: 'Circuit House Road', lat: 26.281, lng: 73.0473, category: 'palace',
      tags: ['history', 'architecture', 'kids'], hours: hours(['09:00', '17:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 100, outdoor: 0.3, effort: 0.2, stepFree: true,
      crowd: crowdCurve('monument').map((value) => value * 0.7),
      description: 'Art Deco palace, part royal home and hotel; the museum wing has clocks, photographs and the classic car collection.',
    }),
    place({
      id: 'sardar-market', name: 'Clock Tower and Sardar Market', area: 'Old City', lat: 26.295, lng: 73.0242, category: 'market',
      tags: ['shopping', 'street-food', 'crafts'], hours: hours(['10:00', '21:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 0, outdoor: 0.8, effort: 0.4, stepFree: false,
      crowd: crowdCurve('market'),
      description: 'Spices, bandhej, tie-dye and silver around the Ghanta Ghar; loud, colourful and best at dusk.',
    }),
    place({
      id: 'toorji-ka-jhalra', name: 'Toorji ka Jhalra stepwell', area: 'Old City', lat: 26.293, lng: 73.0225, category: 'viewpoint',
      tags: ['architecture', 'photography', 'quiet'], hours: hours(['06:00', '22:00']),
      visit: { min: 15, typical: 25 }, ticketInr: 0, outdoor: 1, effort: 0.3, stepFree: false,
      crowd: crowdCurve('viewpoint'),
      description: 'Restored eighteenth-century stepwell in rose sandstone, ringed by cafés.',
    }),
    place({
      id: 'mandore-garden', name: 'Mandore Garden', area: 'Mandore (9 km)', lat: 26.351, lng: 73.0335, category: 'nature',
      tags: ['history', 'architecture', 'nature'], hours: hours(['08:00', '20:00']),
      visit: { min: 45, typical: 60 }, ticketInr: 0, outdoor: 0.9, effort: 0.4, stepFree: false,
      crowd: crowdCurve('park'),
      description: 'Old Marwar capital with temple-shaped cenotaphs of the rulers in a garden full of langurs.',
    }),
    place({
      id: 'mahamandir', name: 'Mahamandir Temple', area: 'Mahamandir', lat: 26.306, lng: 73.042, category: 'temple',
      tags: ['spiritual', 'architecture', 'quiet'], hours: hours(['06:00', '12:00'], ['16:00', '21:00']),
      visit: { min: 20, typical: 30 }, ticketInr: 0, outdoor: 0.3, effort: 0.2, stepFree: true,
      crowd: crowdCurve('temple').map((value) => value * 0.6),
      description: 'Temple of 84 carved pillars built for the Nath yogis in 1812.',
    }),
    place({
      id: 'kaylana-lake', name: 'Kaylana Lake', area: 'Kaylana (8 km)', lat: 26.29, lng: 72.967, category: 'viewpoint',
      tags: ['views', 'quiet', 'photography'], hours: hours(['07:00', '19:30']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 1, effort: 0.15, stepFree: true,
      crowd: crowdCurve('viewpoint'),
      description: 'Lake among volcanic hills west of the city; boating by day, a fine sunset.',
    }),
    place({
      id: 'machiya-park', name: 'Machiya Biological Park', area: 'Kaylana Road', lat: 26.2829, lng: 72.9875, category: 'nature',
      tags: ['nature', 'kids'], hours: hours(['08:00', '17:00']), closedOn: [2],
      visit: { min: 60, typical: 90 }, ticketInr: 70, outdoor: 1, effort: 0.45, stepFree: false,
      crowd: crowdCurve('park'),
      description: 'Desert wildlife park with lions, deer and a sunset point. Closed on Tuesdays.',
    }),
    place({
      id: 'bishnoi-villages', name: 'Bishnoi village safari', area: 'Guda Bishnoi (25 km)', lat: 26.148, lng: 73.128, category: 'experience',
      tags: ['nature', 'crafts', 'quiet', 'photography'], hours: hours(['08:00', '17:00']),
      visit: { min: 180, typical: 240 }, ticketInr: 1500, outdoor: 0.9, effort: 0.35, stepFree: false,
      crowd: crowdCurve('park').map((value) => value * 0.4),
      description: 'Jeep tour of Bishnoi villages: blackbuck by the lake, potters, dhurrie weavers and an opium-tea ceremony.',
    }),
    place({
      id: 'osian-temples', name: 'Osian temples and Sachiya Mata', area: 'Osian (65 km)', lat: 26.7192, lng: 72.9097, category: 'temple',
      tags: ['spiritual', 'history', 'architecture', 'quiet'], hours: hours(['06:00', '19:00']),
      visit: { min: 45, typical: 75 }, ticketInr: 0, outdoor: 0.6, effort: 0.45, stepFree: false,
      crowd: crowdCurve('temple').map((value) => value * 0.7),
      description: 'Eighth-century Hindu and Jain temples in a desert town, crowned by the hilltop Sachiya Mata temple.',
    }),
    place({
      id: 'osian-dunes', name: 'Osian dunes camel ride', area: 'Osian (65 km)', lat: 26.709, lng: 72.92, category: 'experience',
      tags: ['adventure', 'views', 'kids', 'photography'], hours: hours(['16:00', '19:30']),
      visit: { min: 60, typical: 90 }, ticketInr: 500, outdoor: 1, effort: 0.45, stepFree: false,
      crowd: crowdCurve('viewpoint').map((value) => value * 0.5),
      description: 'Sunset camel or jeep ride on the dunes outside Osian; the nearest sand to Jodhpur.',
    }),
    place({
      id: 'janta-sweet-home', name: 'Janta Sweet Home', area: 'Nai Sarak', lat: 26.292, lng: 73.028, category: 'food',
      tags: ['street-food'], hours: hours(['07:00', '22:30']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 0.1, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Mirchi vada, pyaaz kachori and mawa kachori; follow it with a makhaniya lassi at the Clock Tower gate.',
    }),
    place({
      id: 'gypsy-dining', name: 'Gypsy Dining Hall', area: 'Sardarpura', lat: 26.274, lng: 73.008, category: 'food',
      tags: ['street-food'], hours: hours(['11:00', '23:00']),
      visit: { min: 40, typical: 50 }, ticketInr: 0, outdoor: 0, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Big unlimited Rajasthani thali in an air-conditioned hall.',
    }),
    place({
      id: 'indique-rooftop', name: 'Rooftop dining, Pal Haveli', area: 'Gulab Sagar', lat: 26.2945, lng: 73.0235, category: 'food',
      tags: ['fine-dining', 'views', 'quiet'], hours: hours(['12:00', '15:00'], ['19:00', '23:00']),
      visit: { min: 60, typical: 90 }, ticketInr: 0, outdoor: 0.8, effort: 0.2, stepFree: false,
      crowd: crowdCurve('meal').map((value) => value * 0.5), meal: { pureVeg: false },
      description: 'Rooftop with the lit fort and the Clock Tower both in view; book for sunset.',
    }),
    place({
      id: 'mehrangarh-cafe', name: 'Café inside Mehrangarh', area: 'Old City', lat: 26.2968, lng: 73.0195, category: 'food',
      tags: ['quiet', 'views'], hours: hours(['09:00', '17:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 0, outdoor: 0.4, effort: 0.05, stepFree: false,
      crowd: crowdCurve('meal').map((value) => value * 0.6), meal: { pureVeg: false },
      description: 'Shaded courtyard café in the fort: somewhere to sit while the others finish the galleries.',
    }),
  ],
};
