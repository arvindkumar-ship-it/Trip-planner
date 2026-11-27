import type { City } from '@raahgir/engine';
import { hours, place, trafficCurve } from './build';
import { crowdCurve } from './crowdProfiles';

/**
 * Sample catalogue for Pushkar and Ajmer, planned together: the two towns are
 * about 14 km apart over Nag Pahar and families usually see both. Pushkar is
 * a vegetarian town (no meat, eggs or alcohol). Coordinates, timings, prices
 * and climate are approximate; verify each before production.
 */

export const pushkarAjmer: City = {
  id: 'pushkar-ajmer',
  name: 'Pushkar and Ajmer',
  defaultBase: { name: 'Pushkar, near the Brahma Temple', lat: 26.4885, lng: 74.552 },
  climate: {
    monthlyMinMaxC: [
      [8, 23], [11, 26], [17, 32], [22, 37], [26, 40], [27, 37],
      [25, 32], [24, 30], [23, 32], [20, 33], [14, 29], [9, 25],
    ],
  },
  traffic: trafficCurve(1.4),
  places: [
    place({
      id: 'brahma-temple', name: 'Brahma Temple', area: 'Pushkar', lat: 26.4868, lng: 74.5505, category: 'temple',
      tags: ['spiritual', 'culture-show'], hours: hours(['06:00', '13:30'], ['15:00', '21:00']),
      visit: { min: 25, typical: 40 }, ticketInr: 0, outdoor: 0.4, effort: 0.35, stepFree: false,
      crowd: crowdCurve('temple'),
      description: 'One of very few temples to Brahma anywhere, up a flight of marble steps; phones and bags are deposited outside.',
    }),
    place({
      id: 'pushkar-ghats', name: 'Pushkar Lake ghats', area: 'Pushkar', lat: 26.488, lng: 74.553, category: 'viewpoint',
      tags: ['spiritual', 'photography', 'quiet', 'views'], hours: hours(['05:00', '22:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 1, effort: 0.3, stepFree: false,
      crowd: crowdCurve('temple'),
      description: '52 ghats around the sacred lake; shoes off near the water, and politely refuse anyone pressing a "puja" on you.',
    }),
    place({
      id: 'pushkar-aarti', name: 'Evening aarti at the ghats', area: 'Pushkar', lat: 26.4884, lng: 74.5535, category: 'experience',
      tags: ['spiritual', 'culture-show', 'photography'], hours: hours(['18:00', '19:30']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 1, effort: 0.2, stepFree: false,
      crowd: crowdCurve('evening'),
      description: 'Lamps, bells and drums at sunset on Varaha and Gau ghats.',
    }),
    place({
      id: 'savitri-temple', name: 'Savitri Mata Temple ropeway', area: 'Ratnagiri hill, Pushkar', lat: 26.479, lng: 74.5462, category: 'temple',
      tags: ['spiritual', 'views', 'photography'], hours: hours(['06:00', '19:30']),
      visit: { min: 40, typical: 60 }, ticketInr: 200, outdoor: 0.7, effort: 0.3, stepFree: false,
      crowd: crowdCurve('viewpoint'),
      description: 'Hilltop temple to Brahma\'s wife; the ropeway saves a steep climb and the sunset over town and desert is the best view in Pushkar.',
    }),
    place({
      id: 'rangji-temple', name: 'Old Rangji Temple', area: 'Pushkar', lat: 26.4895, lng: 74.5568, category: 'temple',
      tags: ['spiritual', 'architecture'], hours: hours(['06:00', '12:00'], ['16:00', '20:00']),
      visit: { min: 20, typical: 30 }, ticketInr: 0, outdoor: 0.3, effort: 0.2, stepFree: false,
      crowd: crowdCurve('temple').map((value) => value * 0.6),
      description: 'South Indian-style gopuram among Rajput domes, dedicated to Vishnu as Rangji.',
    }),
    place({
      id: 'varaha-temple', name: 'Varaha Temple', area: 'Pushkar', lat: 26.4893, lng: 74.5545, category: 'temple',
      tags: ['spiritual', 'history'], hours: hours(['05:00', '12:00'], ['16:00', '21:00']),
      visit: { min: 15, typical: 25 }, ticketInr: 0, outdoor: 0.3, effort: 0.2, stepFree: false,
      crowd: crowdCurve('temple').map((value) => value * 0.6),
      description: 'Ancient temple to Vishnu\'s boar avatar, rebuilt in the eighteenth century.',
    }),
    place({
      id: 'pushkar-bazaar', name: 'Pushkar Sadar Bazaar', area: 'Pushkar', lat: 26.489, lng: 74.552, category: 'market',
      tags: ['shopping', 'crafts', 'street-food'], hours: hours(['09:00', '22:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 0, outdoor: 0.8, effort: 0.4, stepFree: false,
      crowd: crowdCurve('market'),
      description: 'Silver, embroidered bags, rose products and malpua along the lane that circles the lake.',
    }),
    place({
      id: 'pushkar-dunes', name: 'Pushkar dunes camel ride', area: 'Pushkar', lat: 26.4945, lng: 74.539, category: 'experience',
      tags: ['adventure', 'views', 'kids'], hours: hours(['16:00', '19:00']),
      visit: { min: 60, typical: 90 }, ticketInr: 500, outdoor: 1, effort: 0.45, stepFree: false,
      crowd: crowdCurve('viewpoint').map((value) => value * 0.6),
      description: 'Camel cart or camel ride to the low dunes west of town for sunset; the fair ground hosts the November camel fair.',
    }),
    place({
      id: 'ajmer-dargah', name: 'Ajmer Sharif Dargah', area: 'Ajmer', lat: 26.456, lng: 74.628, category: 'temple',
      tags: ['spiritual', 'culture-show', 'history'], hours: hours(['05:00', '22:00']),
      visit: { min: 45, typical: 75 }, ticketInr: 0, outdoor: 0.5, effort: 0.4, stepFree: false,
      crowd: crowdCurve('temple').map((value) => Math.min(1, value * 1.15)),
      description: 'Shrine of Khwaja Moinuddin Chishti, sacred to people of every faith; qawwali in the evening, heads covered inside.',
    }),
    place({
      id: 'adhai-din-jhonpra', name: 'Adhai Din ka Jhonpra', area: 'Ajmer', lat: 26.4553, lng: 74.6255, category: 'viewpoint',
      tags: ['history', 'architecture', 'photography'], hours: hours(['06:00', '18:00']),
      visit: { min: 20, typical: 30 }, ticketInr: 0, outdoor: 0.7, effort: 0.3, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.6),
      description: 'Twelfth-century mosque of carved temple pillars, a five-minute walk uphill from the Dargah.',
    }),
    place({
      id: 'ana-sagar', name: 'Ana Sagar Lake and Daulat Bagh', area: 'Ajmer', lat: 26.472, lng: 74.6262, category: 'viewpoint',
      tags: ['views', 'quiet', 'kids', 'nature'], hours: hours(['07:00', '21:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 1, effort: 0.2, stepFree: true,
      crowd: crowdCurve('viewpoint'),
      description: 'Shah Jahan\'s marble pavilions on the lake, a garden and boating; pleasant at sunset.',
    }),
    place({
      id: 'soniji-ki-nasiyan', name: 'Soniji ki Nasiyan (Red Temple)', area: 'Ajmer', lat: 26.46, lng: 74.637, category: 'temple',
      tags: ['architecture', 'crafts', 'spiritual', 'kids'], hours: hours(['08:30', '17:30']),
      visit: { min: 25, typical: 40 }, ticketInr: 20, outdoor: 0.1, effort: 0.2, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.5),
      description: 'Jain temple with a hall of gilded wooden models of the Jain universe; children are fascinated.',
    }),
    place({
      id: 'akbari-fort', name: 'Akbari Fort and Museum', area: 'Ajmer', lat: 26.459, lng: 74.633, category: 'museum',
      tags: ['history', 'quiet'], hours: hours(['10:00', '17:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 20, outdoor: 0.3, effort: 0.2, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.3),
      description: 'Akbar\'s palace where Jahangir received the English envoy, now a sculpture and arms museum.',
    }),
    place({
      id: 'taragarh-ajmer', name: 'Taragarh Fort, Ajmer', area: 'Ajmer', lat: 26.443, lng: 74.621, category: 'fort',
      tags: ['views', 'history', 'adventure'], hours: hours(['08:00', '18:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 0, outdoor: 0.9, effort: 0.7, stepFree: false,
      crowd: crowdCurve('viewpoint').map((value) => value * 0.5),
      description: 'Hilltop fort ruins above Ajmer with a shrine and a wide view; a winding road and a rough walk.',
    }),
    place({
      id: 'pushkar-thali', name: 'Thali in Pushkar', area: 'Pushkar', lat: 26.4888, lng: 74.5525, category: 'food',
      tags: ['street-food'], hours: hours(['11:00', '15:30'], ['19:00', '22:00']),
      visit: { min: 40, typical: 50 }, ticketInr: 0, outdoor: 0.1, effort: 0.05, stepFree: false,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Rajasthani thali in the main bazaar; the whole town is vegetarian.',
    }),
    place({
      id: 'pushkar-rooftop', name: 'Rooftop café over the lake', area: 'Pushkar', lat: 26.4878, lng: 74.5518, category: 'food',
      tags: ['quiet', 'views'], hours: hours(['08:00', '22:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 0, outdoor: 0.6, effort: 0.2, stepFree: false,
      crowd: crowdCurve('meal').map((value) => value * 0.6), meal: { pureVeg: true },
      description: 'Any of the rooftops by the Brahma ghat: a slow lunch while others climb to Savitri temple.',
    }),
    place({
      id: 'dargah-bazaar-food', name: 'Food lanes by the Dargah', area: 'Ajmer', lat: 26.4568, lng: 74.6292, category: 'food',
      tags: ['street-food'], hours: hours(['10:00', '23:00']),
      visit: { min: 40, typical: 50 }, ticketInr: 0, outdoor: 0.5, effort: 0.1, stepFree: false,
      crowd: crowdCurve('meal'), meal: { pureVeg: false },
      description: 'Kebabs, biryani, sohan halwa and sweet tea in the bazaar outside the Nizam Gate.',
    }),
    place({
      id: 'ajmer-thali', name: 'Vegetarian thali, Ajmer', area: 'Ajmer', lat: 26.4615, lng: 74.6375, category: 'food',
      tags: ['street-food'], hours: hours(['11:00', '15:30'], ['19:00', '22:30']),
      visit: { min: 40, typical: 50 }, ticketInr: 0, outdoor: 0, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Pure-vegetarian bhojanalayas in the Kesarganj and station area.',
    }),
  ],
};
