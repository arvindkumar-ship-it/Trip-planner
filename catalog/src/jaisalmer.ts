import type { City } from '@raahgir/engine';
import { hours, place, trafficCurve } from './build';
import { crowdCurve } from './crowdProfiles';

/**
 * Sample catalogue for Jaisalmer and the Thar around it (Sam, Kuldhara,
 * Khaba). Coordinates, timings, prices and climate are approximate; verify
 * each against the official source before production.
 */

export const jaisalmer: City = {
  id: 'jaisalmer',
  name: 'Jaisalmer',
  defaultBase: { name: 'Hanuman Choraha, below the fort', lat: 26.9147, lng: 70.9078 },
  climate: {
    monthlyMinMaxC: [
      [8, 24], [11, 27], [17, 33], [22, 38], [26, 42], [28, 41],
      [28, 38], [26, 36], [25, 36], [21, 36], [14, 31], [9, 26],
    ],
  },
  traffic: trafficCurve(1.2),
  places: [
    place({
      id: 'jaisalmer-fort', name: 'Jaisalmer Fort (Sonar Qila)', area: 'Fort', lat: 26.9124, lng: 70.9126, category: 'fort',
      tags: ['history', 'architecture', 'photography', 'shopping'], hours: hours(['06:00', '22:00']),
      visit: { min: 60, typical: 120 }, ticketInr: 0, outdoor: 0.8, effort: 0.55, stepFree: false,
      crowd: crowdCurve('monument'),
      description: 'A living golden fort: lanes of homes, shops and temples inside twelfth-century walls. Free to walk in.',
    }),
    place({
      id: 'fort-palace-museum', name: 'Fort Palace Museum (Raj Mahal)', area: 'Fort', lat: 26.9122, lng: 70.913, category: 'palace',
      tags: ['history', 'architecture', 'views'], hours: hours(['08:00', '18:00']),
      visit: { min: 45, typical: 60 }, ticketInr: 100, outdoor: 0.4, effort: 0.55, stepFree: false,
      crowd: crowdCurve('monument'),
      description: 'The rulers\' seven-storey palace inside the fort; the rooftop looks over the whole city.',
    }),
    place({
      id: 'fort-jain-temples', name: 'Jain temples in the fort', area: 'Fort', lat: 26.9115, lng: 70.9115, category: 'temple',
      tags: ['architecture', 'spiritual', 'quiet'], hours: hours(['07:00', '12:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 50, outdoor: 0.2, effort: 0.35, stepFree: false,
      crowd: crowdCurve('temple').map((value) => value * 0.6),
      description: 'Seven interlinked temples of finely carved yellow sandstone; visitors are allowed only in the morning.',
    }),
    place({
      id: 'patwon-ki-haveli', name: 'Patwon ki Haveli', area: 'Old City', lat: 26.917, lng: 70.9155, category: 'museum',
      tags: ['architecture', 'history', 'photography', 'crafts'], hours: hours(['09:00', '18:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 100, outdoor: 0.3, effort: 0.4, stepFree: false,
      crowd: crowdCurve('monument'),
      description: 'Five merchant mansions in a row, with stone carving as fine as lace; one is a furnished museum.',
    }),
    place({
      id: 'nathmal-haveli', name: 'Nathmal ki Haveli', area: 'Old City', lat: 26.9166, lng: 70.914, category: 'viewpoint',
      tags: ['architecture', 'photography'], hours: hours(['08:00', '19:00']),
      visit: { min: 15, typical: 25 }, ticketInr: 0, outdoor: 0.7, effort: 0.2, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.6),
      description: 'Prime minister\'s mansion carved by two brothers, each finishing one side differently.',
    }),
    place({
      id: 'salim-singh-haveli', name: 'Salim Singh ki Haveli', area: 'Old City', lat: 26.915, lng: 70.9168, category: 'museum',
      tags: ['architecture', 'history'], hours: hours(['08:00', '18:00']),
      visit: { min: 20, typical: 30 }, ticketInr: 50, outdoor: 0.3, effort: 0.35, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.5),
      description: 'Peacock-arched haveli whose top floor flares out like a ship\'s prow.',
    }),
    place({
      id: 'gadisar-lake', name: 'Gadisar Lake', area: 'Gadisar', lat: 26.906, lng: 70.924, category: 'viewpoint',
      tags: ['views', 'photography', 'quiet', 'kids'], hours: hours(['06:00', '21:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 0, outdoor: 1, effort: 0.2, stepFree: false,
      crowd: crowdCurve('viewpoint'),
      description: 'Old water reservoir with shrines and ghats; boating by day and catfish feeding at dawn.',
    }),
    place({
      id: 'desert-culture-centre', name: 'Desert Culture Centre and puppet show', area: 'Gadisar', lat: 26.907, lng: 70.922, category: 'museum',
      tags: ['crafts', 'culture-show', 'kids', 'history'], hours: hours(['10:00', '20:00']),
      visit: { min: 30, typical: 50 }, ticketInr: 50, outdoor: 0.1, effort: 0.15, stepFree: true,
      crowd: crowdCurve('evening'),
      description: 'Small museum of desert life and instruments, with a puppet show in the early evening.',
    }),
    place({
      id: 'vyas-chhatri', name: 'Vyas Chhatri sunset point', area: 'Brahmin cenotaphs', lat: 26.9195, lng: 70.904, category: 'viewpoint',
      tags: ['views', 'photography', 'quiet'], hours: hours(['06:00', '20:00']),
      visit: { min: 25, typical: 40 }, ticketInr: 50, outdoor: 1, effort: 0.35, stepFree: false,
      crowd: crowdCurve('viewpoint'),
      description: 'Sandstone cenotaphs facing the fort; the walls turn gold at sunset.',
    }),
    place({
      id: 'bada-bagh', name: 'Bada Bagh', area: 'Bada Bagh (6 km)', lat: 26.954, lng: 70.877, category: 'viewpoint',
      tags: ['photography', 'history', 'quiet'], hours: hours(['07:00', '19:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 100, outdoor: 1, effort: 0.35, stepFree: false,
      crowd: crowdCurve('viewpoint').map((value) => value * 0.7),
      description: 'Royal cenotaphs on a ridge with wind turbines behind; best at sunrise.',
    }),
    place({
      id: 'lodurva', name: 'Lodurva Jain Temple', area: 'Lodurva (16 km)', lat: 26.975, lng: 70.804, category: 'temple',
      tags: ['spiritual', 'architecture', 'quiet'], hours: hours(['06:00', '19:00']),
      visit: { min: 25, typical: 40 }, ticketInr: 0, outdoor: 0.4, effort: 0.25, stepFree: false,
      crowd: crowdCurve('temple').map((value) => value * 0.4),
      description: 'Carved temple at the ruined old capital of the Bhatis, with a kalpavriksha in brass.',
    }),
    place({
      id: 'kuldhara', name: 'Kuldhara abandoned village', area: 'Kuldhara (18 km)', lat: 26.808, lng: 70.7975, category: 'viewpoint',
      tags: ['history', 'photography', 'quiet', 'adventure'], hours: hours(['08:00', '18:00']),
      visit: { min: 30, typical: 45 }, ticketInr: 50, outdoor: 1, effort: 0.4, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.6),
      description: 'Paliwal village emptied overnight two centuries ago, now rows of roofless stone houses and legends.',
    }),
    place({
      id: 'akal-fossil-park', name: 'Akal Wood Fossil Park', area: 'Barmer Road (17 km)', lat: 26.834, lng: 70.787, category: 'nature',
      tags: ['science', 'nature', 'kids'], hours: hours(['08:00', '17:00']),
      visit: { min: 25, typical: 40 }, ticketInr: 30, outdoor: 1, effort: 0.3, stepFree: false,
      crowd: crowdCurve('park').map((value) => value * 0.3),
      description: 'Petrified tree trunks 180 million years old, from when this desert was forest.',
    }),
    place({
      id: 'khaba-fort', name: 'Khaba Fort', area: 'Khaba (35 km)', lat: 26.8, lng: 70.64, category: 'fort',
      tags: ['history', 'views', 'quiet', 'photography'], hours: hours(['08:00', '18:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 50, outdoor: 0.9, effort: 0.5, stepFree: false,
      crowd: crowdCurve('monument').map((value) => value * 0.4),
      description: 'Small fort above another abandoned Paliwal village, with a fossil display and peacocks.',
    }),
    place({
      id: 'sam-dunes', name: 'Sam Sand Dunes sunset and camel ride', area: 'Sam (42 km)', lat: 26.8333, lng: 70.5, category: 'experience',
      tags: ['adventure', 'views', 'photography', 'kids'], hours: hours(['15:30', '19:30']),
      visit: { min: 90, typical: 150 }, ticketInr: 500, outdoor: 1, effort: 0.5, stepFree: false,
      crowd: crowdCurve('viewpoint'),
      description: 'The big dunes of the Thar: camel or jeep out at golden hour and sit on the sand for sunset.',
    }),
    place({
      id: 'sam-desert-camp', name: 'Desert camp evening, Sam', area: 'Sam (40 km)', lat: 26.84, lng: 70.53, category: 'experience',
      tags: ['culture-show', 'kids', 'street-food'], hours: hours(['18:30', '22:30']),
      visit: { min: 120, typical: 180 }, ticketInr: 1500, outdoor: 0.8, effort: 0.2, stepFree: false,
      crowd: crowdCurve('evening'), meal: { pureVeg: false },
      description: 'Folk music, Kalbelia dance and a Rajasthani buffet around a fire; ask the camp for a vegetarian-only kitchen if it matters.',
    }),
    place({
      id: 'jaisalmer-thali', name: 'Rajasthani thali near Hanuman Choraha', area: 'Hanuman Choraha', lat: 26.914, lng: 70.9085, category: 'food',
      tags: ['street-food'], hours: hours(['11:00', '15:30'], ['19:00', '22:30']),
      visit: { min: 40, typical: 50 }, ticketInr: 0, outdoor: 0, effort: 0.05, stepFree: true,
      crowd: crowdCurve('meal'), meal: { pureVeg: true },
      description: 'Vegetarian thali halls below the fort: ker sangri, gatte and bajra roti.',
    }),
    place({
      id: 'fort-view-rooftop', name: 'Rooftop café facing the fort', area: 'Old City', lat: 26.9135, lng: 70.915, category: 'food',
      tags: ['views', 'quiet'], hours: hours(['08:00', '22:30']),
      visit: { min: 45, typical: 60 }, ticketInr: 0, outdoor: 0.7, effort: 0.15, stepFree: false,
      crowd: crowdCurve('meal').map((value) => value * 0.6), meal: { pureVeg: false },
      description: 'Any of the rooftops looking at the fort walls; best when they light up.',
    }),
    place({
      id: 'fort-cafe', name: 'Café inside the fort', area: 'Fort', lat: 26.912, lng: 70.9123, category: 'food',
      tags: ['quiet', 'views'], hours: hours(['08:00', '21:00']),
      visit: { min: 40, typical: 60 }, ticketInr: 0, outdoor: 0.4, effort: 0.05, stepFree: false,
      crowd: crowdCurve('meal').map((value) => value * 0.6), meal: { pureVeg: false },
      description: 'Small cafés on the fort ramparts: a shaded wait while others see the palace and temples.',
    }),
  ],
};
