import type { City } from '@raahgir/engine';
import { hours, place, trafficCurve } from './build';
import { crowdCurve } from './crowdProfiles';

/**
 * Sample catalogue for Bikaner, with Deshnoke and Gajner as day trips.
 * Coordinates, timings, prices and climate are approximate; verify each
 * against the official source before production.
 */

export const bikaner: City = {
  id: 'bikaner',
  name: 'Bikaner',
  defaultBase: { name: 'Station Road, near Junagarh', lat: 28.02, lng: 73.316 },
  climate: {
    monthlyMinMaxC: [
      [6, 22], [9, 26], [15, 32], [21, 38], [26, 42], [28, 41],
      [28, 38], [26, 36], [25, 36], [19, 36], [12, 30], [7, 24],
    ],
  },
  traffic: trafficCurve(1.35),
  places: [
    place({
      id: 'junagarh', name: 'Junagarh Fort', area: 'City centre', lat: 28.0221, lng: 73.3188, category: 'fort',
      tags: ['history', 'architecture', 'crafts', 'photography'], hours: hours(['10:00', '16:30']),
      visit: { min: 60, typical: 90 }, ticketInr: 100, outdoor: 0.4, effort: 0.45, stepFree: false,
      crowd: crowdCurve('monument'),
      description: 'A fort never conquered, with gold-leaf and lacquer rooms among the finest in Rajasthan; guided entry.',
    }),
    place({
      id: 'lalgarh-palace', name: 'Lalgarh Palace and Sadul Museum', area: 'Lalgarh', lat: 28.044, lng: 73.315, category: 'palace',
      tags: ['history', 'architecture', 'quiet'], hours: hours(['10:00', '17:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 50, outdoor: 0.3, effort: 0.25, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.5),
      description: 'Red sandstone palace of 1902 with latticework, hunting trophies and old photographs.',
    }),
    place({
      id: 'ganga-museum', name: 'Ganga Government Museum', area: 'Public Park', lat: 28.0185, lng: 73.325, category: 'museum',
      tags: ['history', 'quiet', 'crafts'], hours: hours(['10:00', '17:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 20, outdoor: 0.1, effort: 0.2, stepFree: true,
      crowd: crowdCurve('monument').map((value) => value * 0.3),
      description: 'Harappan finds, terracottas and miniature paintings in a quiet old building.',
    }),
    place({
      id: 'rampuria-havelis', name: 'Rampuria Havelis', area: 'Old City', lat: 28.0145, lng: 73.31, category: 'viewpoint',
      tags: ['architecture', 'photography', 'history', 'quiet'], hours: hours(['08:00', '19:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 0.9, effort: 0.35, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.4),
      description: 'Red sandstone merchant mansions in narrow old-city lanes; best seen on a walk or tuk-tuk.',
    }),
    place({
      id: 'bhandasar-temple', name: 'Bhandasar Jain Temple', area: 'Old City', lat: 28.0072, lng: 73.3074, category: 'temple',
      tags: ['spiritual', 'architecture', 'quiet'], hours: hours(['05:00', '13:00'], ['17:00', '20:30']),
      visit: { min: 25, typical: 40 }, ticketInr: 0, outdoor: 0.3, effort: 0.3, stepFree: false,
      crowd: crowdCurve('temple').map((value) => value * 0.6),
      description: 'Fifteenth-century temple with bright frescoes; legend says ghee went into its mortar.',
    }),
    place({
      id: 'laxminath-temple', name: 'Laxminath Temple', area: 'Old City', lat: 28.0083, lng: 73.302, category: 'temple',
      tags: ['spiritual', 'architecture'], hours: hours(['05:00', '12:00'], ['16:00', '21:00']),
      visit: { min: 20, typical: 30 }, ticketInr: 0, outdoor: 0.3, effort: 0.2, stepFree: true,
      crowd: crowdCurve('temple'),
      description: 'The city\'s oldest Vishnu temple, a few minutes from Bhandasar.',
    }),
    place({
      id: 'camel-research-centre', name: 'National Research Centre on Camel', area: 'Jorbeer (8 km)', lat: 28.0, lng: 73.38, category: 'nature',
      tags: ['kids', 'science', 'nature'], hours: hours(['12:00', '18:00']),
      visit: { min: 45, typical: 60 }, ticketInr: 50, outdoor: 0.9, effort: 0.3, stepFree: false,
      crowd: crowdCurve('park'),
      description: 'Camel breeding farm with a small museum, rides and camel-milk ice cream; come at feeding time in the afternoon.',
    }),
    place({
      id: 'karni-mata-deshnoke', name: 'Karni Mata Temple', area: 'Deshnoke (30 km)', lat: 27.7905, lng: 73.341, category: 'temple',
      tags: ['spiritual', 'culture-show'], hours: hours(['04:00', '22:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 0.4, effort: 0.25, stepFree: false,
      crowd: crowdCurve('temple'),
      description: 'Silver-doored temple where thousands of rats are revered; seeing a white one is lucky. Barefoot inside.',
    }),
    place({
      id: 'gajner', name: 'Gajner Lake and Palace', area: 'Gajner (32 km)', lat: 27.95, lng: 73.06, category: 'nature',
      tags: ['nature', 'quiet', 'views', 'history'], hours: hours(['08:00', '18:00']),
      visit: { min: 45, typical: 75 }, ticketInr: 300, outdoor: 0.7, effort: 0.25, stepFree: false,
      crowd: crowdCurve('park').map((value) => value * 0.3),
      description: 'Lakeside hunting lodge of the Bikaner rulers, now a heritage hotel; winter birds on the water.',
    }),
    place({
      id: 'kote-gate-market', name: 'Kote Gate and bhujia market', area: 'Kote Gate', lat: 28.016, lng: 73.318, category: 'market',
      tags: ['shopping', 'street-food'], hours: hours(['10:00', '21:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 0, outdoor: 0.7, effort: 0.35, stepFree: false,
      crowd: crowdCurve('market'),
      description: 'Bikaneri bhujia, papad and rasgulla to take home, plus camel-leather goods.',
    }),
    place({
      id: 'chhotu-motu-joshi', name: 'Chhotu Motu Joshi Sweets', area: 'Station Road', lat: 28.017, lng: 73.3135, category: 'food',
      tags: ['street-food'], hours: hours(['07:00', '22:30']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 0.1, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Kachori, samosa and hot rasgulla in a busy old sweet shop.',
    }),
    place({
      id: 'bikaner-thali', name: 'Thali near Junagarh', area: 'City centre', lat: 28.0205, lng: 73.317, category: 'food',
      tags: ['street-food'], hours: hours(['11:00', '15:30'], ['19:00', '22:30']),
      visit: { min: 40, typical: 50 }, ticketInr: 0, outdoor: 0, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Vegetarian bhojanalayas a short walk from the fort gate.',
    }),
    place({
      id: 'laxmi-niwas-dining', name: 'Palace dining, Laxmi Niwas', area: 'Lalgarh', lat: 28.0447, lng: 73.3155, category: 'food',
      tags: ['fine-dining', 'history', 'quiet'], hours: hours(['12:30', '15:00'], ['19:00', '22:30']),
      visit: { min: 60, typical: 90 }, ticketInr: 0, outdoor: 0.2, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal').map((value) => value * 0.5), meal: { pureVeg: false },
      description: 'Royal Rajasthani dinner in the Lalgarh palace wing; reservation advised.',
    }),
    place({
      id: 'deshnoke-prasad', name: 'Prasad and snacks at Deshnoke', area: 'Deshnoke (30 km)', lat: 27.7898, lng: 73.3415, category: 'food',
      tags: ['street-food'], hours: hours(['07:00', '21:00']),
      visit: { min: 30, typical: 40 }, ticketInr: 0, outdoor: 0.5, effort: 0.05, stepFree: false,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Vegetarian stalls outside the temple for kachori and chai.',
    }),
  ],
};
