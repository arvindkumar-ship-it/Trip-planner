import type { City } from '@raahgir/engine';
import { hours, place, trafficCurve } from './build';
import { crowdCurve } from './crowdProfiles';

/**
 * Sample catalogue for Shekhawati, the "open-air art gallery" of painted
 * havelis, with Mandawa as the base and Nawalgarh, Fatehpur, Dundlod,
 * Jhunjhunu and Salasar Balaji around it. Coordinates, timings, prices and
 * climate are approximate; verify each before production.
 */

export const shekhawati: City = {
  id: 'shekhawati',
  name: 'Shekhawati (Mandawa)',
  defaultBase: { name: 'Mandawa, near the castle', lat: 28.0555, lng: 75.1497 },
  climate: {
    monthlyMinMaxC: [
      [5, 21], [8, 25], [14, 31], [20, 37], [25, 41], [28, 41],
      [27, 37], [26, 35], [24, 35], [18, 34], [11, 29], [6, 23],
    ],
  },
  traffic: trafficCurve(1.1),
  places: [
    place({
      id: 'mandawa-castle', name: 'Castle Mandawa', area: 'Mandawa', lat: 28.0545, lng: 75.148, category: 'palace',
      tags: ['history', 'architecture', 'photography'], hours: hours(['09:00', '18:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 300, outdoor: 0.4, effort: 0.35, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.4),
      description: 'Eighteenth-century fort, now a heritage hotel, with painted rooms; non-guests pay an entry fee.',
    }),
    place({
      id: 'mandawa-havelis', name: 'Painted havelis of Mandawa', area: 'Mandawa', lat: 28.056, lng: 75.151, category: 'museum',
      tags: ['architecture', 'crafts', 'photography', 'history'], hours: hours(['09:00', '18:00']),
      visit: { min: 60, typical: 90 }, ticketInr: 100, outdoor: 0.6, effort: 0.45, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.5),
      description: 'Goenka, Murmuria, Jhunjhunwala and Chokhani havelis, walls painted with gods, trains and motor cars; each charges a small fee.',
    }),
    place({
      id: 'podar-haveli', name: 'Dr Ramnath A. Podar Haveli Museum', area: 'Nawalgarh (30 km)', lat: 27.851, lng: 75.272, category: 'museum',
      tags: ['crafts', 'history', 'architecture', 'kids'], hours: hours(['08:30', '18:00']),
      visit: { min: 45, typical: 60 }, ticketInr: 100, outdoor: 0.3, effort: 0.3, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.5),
      description: 'The best-restored haveli in the region, with galleries on Rajasthani costume, weddings and musical instruments.',
    }),
    place({
      id: 'morarka-haveli', name: 'Morarka Haveli Museum', area: 'Nawalgarh (30 km)', lat: 27.856, lng: 75.271, category: 'museum',
      tags: ['architecture', 'crafts', 'quiet'], hours: hours(['08:00', '19:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 100, outdoor: 0.4, effort: 0.3, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.4),
      description: 'Haveli with original, never-repainted frescoes, including scenes from the Ramayana.',
    }),
    place({
      id: 'le-prince-haveli', name: 'Nadine Le Prince Haveli', area: 'Fatehpur (22 km)', lat: 27.992, lng: 74.957, category: 'museum',
      tags: ['crafts', 'architecture', 'quiet'], hours: hours(['09:00', '18:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 200, outdoor: 0.4, effort: 0.3, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.3),
      description: 'Haveli restored by a French artist as a cultural centre, with a gallery and courtyard café.',
    }),
    place({
      id: 'dundlod-fort', name: 'Dundlod Fort', area: 'Dundlod (25 km)', lat: 27.969, lng: 75.2345, category: 'fort',
      tags: ['history', 'architecture'], hours: hours(['09:00', '18:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 100, outdoor: 0.5, effort: 0.35, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.3),
      description: 'Small moated fort with a Diwan-i-Khas of portraits and Belgian mirrors.',
    }),
    place({
      id: 'rani-sati-temple', name: 'Rani Sati Temple', area: 'Jhunjhunu (27 km)', lat: 28.1355, lng: 75.395, category: 'temple',
      tags: ['spiritual', 'architecture'], hours: hours(['05:00', '13:00'], ['15:00', '22:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 0.4, effort: 0.25, stepFree: true,
      crowd: crowdCurve('temple'),
      description: 'Large marble temple complex, a major pilgrimage for Marwari families.',
    }),
    place({
      id: 'khetri-mahal', name: 'Khetri Mahal', area: 'Jhunjhunu (27 km)', lat: 28.13, lng: 75.396, category: 'palace',
      tags: ['architecture', 'history', 'views'], hours: hours(['08:00', '18:00']),
      visit: { min: 25, typical: 40 }, ticketInr: 50, outdoor: 0.6, effort: 0.45, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.3),
      description: 'The "wind palace" of 1770, built without doors so the breeze runs through; ramps instead of stairs.',
    }),
    place({
      id: 'salasar-balaji', name: 'Salasar Balaji Temple', area: 'Salasar (60 km)', lat: 27.7215, lng: 74.711, category: 'temple',
      tags: ['spiritual'], hours: hours(['05:00', '14:00'], ['16:00', '22:00']),
      visit: { min: 60, typical: 90 }, ticketInr: 0, outdoor: 0.5, effort: 0.45, stepFree: false,
      crowd: crowdCurve('temple').map((value) => Math.min(1, value * 1.2)),
      description: 'Bearded Hanuman, one of Rajasthan\'s biggest pilgrimages; long queues on Tuesdays, Saturdays and Purnima.',
    }),
    place({
      id: 'mandawa-thali', name: 'Thali in Mandawa', area: 'Mandawa', lat: 28.0555, lng: 75.15, category: 'food',
      tags: ['street-food'], hours: hours(['11:00', '15:30'], ['19:00', '22:00']),
      visit: { min: 40, typical: 50 }, ticketInr: 0, outdoor: 0.1, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Vegetarian Marwari thali in the bazaar.',
    }),
    place({
      id: 'haveli-hotel-lunch', name: 'Lunch at a haveli hotel', area: 'Mandawa', lat: 28.0548, lng: 75.1485, category: 'food',
      tags: ['quiet', 'history'], hours: hours(['12:00', '15:30'], ['19:00', '22:30']),
      visit: { min: 45, typical: 60 }, ticketInr: 0, outdoor: 0.4, effort: 0.05, stepFree: false,
      crowd: crowdCurve('meal').map((value) => value * 0.5), meal: { pureVeg: false },
      description: 'Courtyard dining in a restored haveli; a cool place to wait while others walk the lanes.',
    }),
    place({
      id: 'salasar-bhojanalaya', name: 'Bhojanalaya at Salasar', area: 'Salasar (60 km)', lat: 27.721, lng: 74.7115, category: 'food',
      tags: ['street-food'], hours: hours(['08:00', '22:00']),
      visit: { min: 40, typical: 50 }, ticketInr: 0, outdoor: 0.1, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Dharamshala dining halls by the temple serving simple vegetarian meals.',
    }),
  ],
};
