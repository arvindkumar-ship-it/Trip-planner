/**
 * What a family wants to know before choosing a place: why it is famous, what not to
 * miss, when to go, what to wear and what to eat nearby. Written by hand for the places
 * people come to Rajasthan for; every other place shows its catalogue description.
 *
 * `popularity` (0..1) is how much a first-time visitor would regret missing a place. The
 * planner uses it so the landmarks stay in a plan even before anyone has said what they
 * like. `photo` names a Wikimedia Commons file chosen by hand; places without one get a
 * photo found on Commons by the server (see server/src/services/photos.ts).
 *
 * Facts here are stable ones (history, what a place is known for). Timings, prices and
 * closures live on the place itself and are checked separately.
 */

export interface PlaceGuide {
  /** One sentence: what the place is. */
  summary: string;
  /** Why people come. */
  famousFor: string;
  dontMiss: string[];
  bestTime: string;
  wear?: string;
  eat?: string[];
  /** Plain advice for a family (steps, shade, rules). */
  familyNote?: string;
}

export const POPULARITY: Record<string, number> = {
  // Jaipur
  'amber-fort': 1,
  'hawa-mahal': 1,
  'city-palace': 0.95,
  'jantar-mantar': 0.85,
  'jal-mahal': 0.8,
  'nahargarh-fort': 0.8,
  'panna-meena-kund': 0.7,
  'albert-hall': 0.65,
  'patrika-gate': 0.6,
  'jaigarh-fort': 0.55,
  'govind-dev-ji': 0.55,
  galtaji: 0.55,
  'birla-mandir': 0.5,
  'johari-bazaar': 0.5,
  'chokhi-dhani': 0.5,
  abhaneri: 0.55,
  'jhalana-safari': 0.45,
  'anokhi-museum': 0.35,
  // Udaipur
  'city-palace-udaipur': 1,
  'pichola-boat': 0.95,
  'jagdish-temple': 0.7,
  'bagore-ki-haveli': 0.65,
  'dharohar-show': 0.6,
  'ambrai-ghat': 0.7,
  'fateh-sagar': 0.6,
  'saheliyon-ki-bari': 0.6,
  sajjangarh: 0.7,
  'kumbhalgarh-fort': 0.85,
  ranakpur: 0.8,
  'karni-mata-ropeway': 0.4,
  // Jodhpur
  mehrangarh: 1,
  'jaswant-thada': 0.75,
  'umaid-bhawan': 0.7,
  'toorji-ka-jhalra': 0.6,
  'sardar-market': 0.6,
  'mandore-garden': 0.45,
  // Jaisalmer
  'jaisalmer-fort': 1,
  'patwon-ki-haveli': 0.8,
  'gadisar-lake': 0.75,
  'sam-dunes': 0.9,
  'sam-desert-camp': 0.7,
  kuldhara: 0.55,
  'bada-bagh': 0.5,
  'fort-jain-temples': 0.55,
  // Pushkar and Ajmer
  'brahma-temple': 0.9,
  'pushkar-ghats': 0.9,
  'pushkar-aarti': 0.8,
  'ajmer-dargah': 0.85,
  'savitri-temple': 0.5,
  'ana-sagar': 0.45,
  // Mount Abu
  'dilwara-temples': 1,
  'nakki-lake': 0.85,
  'sunset-point': 0.6,
  'guru-shikhar': 0.55,
  // Bikaner
  junagarh: 1,
  'karni-mata-deshnoke': 0.8,
  'lalgarh-palace': 0.6,
  'camel-research-centre': 0.5,
  // Chittorgarh
  'vijay-stambh': 1,
  'rana-kumbha-palace': 0.8,
  'padmini-palace': 0.75,
  'kirti-stambh': 0.6,
  // Ranthambore
  'ranthambore-safari': 1,
  'ranthambore-fort': 0.8,
  'trinetra-ganesh': 0.6,
  // Bundi
  'bundi-palace': 1,
  'raniji-ki-baori': 0.85,
  'taragarh-bundi': 0.6,
  'sukh-mahal': 0.5,
  // Kota
  'chambal-riverfront': 0.8,
  'kota-garh-palace': 0.7,
  'seven-wonders': 0.5,
  // Bharatpur
  keoladeo: 1,
  'deeg-palace': 0.6,
  lohagarh: 0.5,
  // Alwar and Sariska
  'sariska-safari': 0.85,
  'bhangarh-fort': 0.85,
  'bala-quila': 0.55,
  'siliserh-lake': 0.5,
  // Shekhawati
  'mandawa-havelis': 1,
  'podar-haveli': 0.7,
  'mandawa-castle': 0.6,
  'salasar-balaji': 0.6,
};

/** Hand-picked Wikimedia Commons files ("File:" omitted) for the headline places. */
export const PHOTO_FILES: Record<string, string> = {
  'amber-fort': 'Jaipur 03-2016 02 Amber Fort.jpg',
  'hawa-mahal': 'East facade Hawa Mahal Jaipur from ground level (July 2022) - img 01.jpg',
  'city-palace': '20191218 Mubarak Mahal, City Palace, Jaipur 0936 9032.jpg',
  'jal-mahal': 'Jaipur 03-2016 39 Jal Mahal - Water Palace.jpg',
  'nahargarh-fort': 'View from Nahargarh Fort, Jaipur, 20191218 1510 9281.jpg',
  'jantar-mantar': '20191218 Brihat Samrat Yantra, Jantar Mantar, Jaipur, 0909 8993.jpg',
  'patrika-gate': 'Patrika Gate, Jawahar Circle, Jaipur.jpg',
  'albert-hall': 'Jaipur 03-2016 28 Albert Hall Museum.jpg',
  'panna-meena-kund': '20191219 Panna Meena ka Kund step well, Amber, Jaipur, 1132 9646.jpg',
  galtaji: 'Zanana Kund Aur Galta Ji Ka Mandir - edited.jpg',
  abhaneri: 'Abhaneri-Chand Baori-12-Stufenbrunnen-2018-gje.jpg',
  'city-palace-udaipur': '20191207 City Palace, Udaipur 1701 7325.jpg',
  'pichola-boat': 'Lake Pichola at sunset, Udaipur, Rajasthan, India.jpg',
  'pushkar-ghats': '20191214 Ghats in Pushkar 1713 8593.jpg',
  mehrangarh: '20191210 Mehrangarh Fort, Jodhpur 1016 7834.jpg',
  'sam-dunes': 'Camels at Sam sand dunes, Jaisalmer (44753465845).jpg',
  'ranthambore-safari': '080 Bengal tiger in Ranthambore National Park Photo by Giles Laurent.jpg',
};

export const GUIDES: Record<string, PlaceGuide> = {
  /* ---------------- Jaipur ---------------- */
  'amber-fort': {
    summary: 'Hilltop palace of the Kachwaha kings above Maota Lake, begun under Raja Man Singh I in the 1590s.',
    famousFor: 'One of the Hill Forts of Rajasthan, a UNESCO World Heritage Site, and Jaipur’s grandest sight.',
    dontMiss: ['Sheesh Mahal, the hall of mirrors', 'Ganesh Pol, the painted gateway', 'The view over Maota Lake from the ramparts'],
    bestTime: 'Early morning, before the tour buses and the heat.',
    wear: 'Shoes with grip for the stone ramps. Shoulders and knees covered for Shila Devi temple inside.',
    eat: ['Dal baati churma', 'Kachori and mirchi vada in Amer town'],
    familyNote: 'Long ramps and many steps. Those who would rather not climb can see the stepwell and Anokhi Museum nearby.',
  },
  'hawa-mahal': {
    summary: 'The Palace of Winds, built in 1799 by Maharaja Sawai Pratap Singh so the royal women could watch the street unseen.',
    famousFor: 'Its five-storey pink sandstone facade of latticed windows.',
    dontMiss: ['The facade from the cafés across the road', 'The upper floors, with views to Jantar Mantar and City Palace'],
    bestTime: 'Morning, when the sun lights the east-facing facade.',
    wear: 'Comfortable shoes. Inside it is ramps rather than stairs.',
    eat: ['Pyaaz kachori', 'A glass of lassi in the old city'],
    familyNote: 'The view from outside needs no walking at all.',
  },
  'city-palace': {
    summary: 'The royal residence built from 1727 by Sawai Jai Singh II, founder of Jaipur. Part of it is still the royal family’s home.',
    famousFor: 'Pritam Niwas Chowk and its four painted gates for the seasons.',
    dontMiss: ['The Peacock Gate', 'Mubarak Mahal’s textile gallery', 'The two giant silver urns in Diwan-i-Khas'],
    bestTime: 'Mid-morning, after Amber or before lunch.',
    wear: 'Light layers; the courtyards are open to the sun.',
    eat: ['Ghewar from an old-city sweet shop', 'A Rajasthani thali'],
    familyNote: 'Mostly flat courtyards. Good for every age.',
  },
  'jantar-mantar': {
    summary: 'An 18th-century observatory of giant stone instruments built by Sawai Jai Singh II.',
    famousFor: 'A UNESCO World Heritage Site, with one of the world’s largest stone sundials.',
    dontMiss: ['Samrat Yantra, the great sundial', 'The twelve zodiac instruments'],
    bestTime: 'A sunny late morning, when the sundials read best.',
    wear: 'A hat. There is very little shade.',
    familyNote: 'Children enjoy telling the time from the shadows.',
  },
  'jal-mahal': {
    summary: 'A palace in the middle of Man Sagar Lake, seen from the lakeside promenade on the Amer road.',
    famousFor: 'Its reflection in the still water.',
    dontMiss: ['The promenade at golden hour'],
    bestTime: 'Sunrise, or the hour before sunset.',
    familyNote: 'A short, flat stop. Visitors watch from the shore.',
  },
  'nahargarh-fort': {
    summary: 'A fort on the Aravalli ridge above Jaipur, built in 1734 by Sawai Jai Singh II.',
    famousFor: 'The sunset view over the whole Pink City.',
    dontMiss: ['Madhavendra Bhawan, the queens’ suites', 'Sunset from the western ramparts'],
    bestTime: 'Arrive an hour before sunset.',
    wear: 'A light shawl in winter evenings; the ridge gets windy.',
    familyNote: 'Cars go most of the way up the ghat road.',
  },
  'panna-meena-kund': {
    summary: 'A 16th-century stepwell near Amber Fort with criss-crossing stairs on every side.',
    famousFor: 'Its perfect symmetry, one of Jaipur’s most photographed corners.',
    dontMiss: ['The pattern of stairs from the top edge'],
    bestTime: 'Soft morning light.',
    familyNote: 'Flat around the rim. Going down the steps is sometimes not allowed.',
  },
  'albert-hall': {
    summary: 'Rajasthan’s oldest museum, opened in 1887 in an Indo-Saracenic building by Samuel Swinton Jacob.',
    famousFor: 'An Egyptian mummy, miniature paintings, carpets and arms.',
    dontMiss: ['The mummy gallery', 'The building lit up after dark'],
    bestTime: 'Late afternoon, then stay for the lights.',
    familyNote: 'Indoors and shaded, good for the hottest hours.',
  },
  'patrika-gate': {
    summary: 'A gateway at Jawahar Circle painted with scenes from every corner of Rajasthan.',
    famousFor: 'Its colours, and its photographs.',
    dontMiss: ['The painted ceilings of each arch'],
    bestTime: 'Early morning, before it gets busy.',
  },
  galtaji: {
    summary: 'A temple complex in a rocky gorge east of the city, fed by natural springs.',
    famousFor: 'Its sacred tanks and its many monkeys.',
    dontMiss: ['The upper tank', 'The Sun Temple on the ridge for the view'],
    bestTime: 'Morning, or late afternoon.',
    wear: 'Modest clothes. Shoes come off at the shrines.',
    familyNote: 'Uneven steps. Keep food out of sight of the monkeys.',
  },
  'govind-dev-ji': {
    summary: 'The Krishna temple inside the City Palace complex, the heart of Jaipur’s devotional life.',
    famousFor: 'Its darshan times through the day, each with its own crowd of devotees.',
    dontMiss: ['An evening aarti'],
    bestTime: 'Just after a darshan opens, before the crowd builds.',
    wear: 'Modest clothes.',
  },
  'birla-mandir': {
    summary: 'A white marble Lakshmi Narayan temple at the foot of Moti Dungri hill.',
    famousFor: 'Its marble glowing at night.',
    dontMiss: ['The carved scenes on the outer walls'],
    bestTime: 'Evening, when it is lit.',
    wear: 'Modest clothes. Shoes off inside.',
  },
  'johari-bazaar': {
    summary: 'The old city’s jewellers’ market under the pink arcades.',
    famousFor: 'Gemstones, silver, and bandhej and leheriya textiles.',
    dontMiss: ['The textile lanes off the main road'],
    bestTime: 'Late afternoon into the evening.',
    eat: ['Kulfi', 'Chaat in the lanes'],
  },
  'chokhi-dhani': {
    summary: 'A recreated Rajasthani village with folk dance, puppets and a traditional dinner.',
    famousFor: 'A whole evening of Rajasthani culture in one place.',
    dontMiss: ['The puppet show', 'Dinner served on the floor, village style'],
    bestTime: 'Evening.',
    familyNote: 'Easy for every age; plenty to keep children busy.',
  },
  abhaneri: {
    summary: 'Chand Baori, one of India’s deepest stepwells, built around the 9th century at Abhaneri.',
    famousFor: 'About thirteen storeys of steps in a perfect geometric pattern.',
    dontMiss: ['The pavilion on the north side', 'Harshat Mata temple next door'],
    bestTime: 'Morning, as a day trip on the Agra road.',
  },
  'jhalana-safari': {
    summary: 'A leopard safari in the Jhalana forest, inside Jaipur’s city limits.',
    famousFor: 'A good chance of seeing leopards close to a big city.',
    dontMiss: ['The early morning shift'],
    bestTime: 'The first shift of the day.',
    wear: 'Earth colours and a warm layer in winter mornings.',
  },
  /* ---------------- Udaipur ---------------- */
  'city-palace-udaipur': {
    summary: 'A palace complex on the bank of Lake Pichola, built over nearly four centuries by the rulers of Mewar.',
    famousFor: 'Its views over the lake and its courtyards of glass and mosaic.',
    dontMiss: ['Mor Chowk’s peacock mosaics', 'The lake view from the upper terraces'],
    bestTime: 'Morning, before the groups.',
    wear: 'Comfortable shoes; there are many stairs between floors.',
    eat: ['Dal baati', 'Mewari thali'],
  },
  'pichola-boat': {
    summary: 'A boat ride on Lake Pichola past the Lake Palace and Jag Mandir.',
    famousFor: 'Udaipur seen from the water, the way it was meant to be seen.',
    dontMiss: ['The palace walls in the last light'],
    bestTime: 'The sunset ride.',
    familyNote: 'Seated the whole way. Good for grandparents.',
  },
  'jagdish-temple': {
    summary: 'A carved Vishnu temple built in 1651 by Maharana Jagat Singh I, steps from City Palace.',
    famousFor: 'Its stone carving and its evening aarti.',
    dontMiss: ['The bronze Garuda facing the shrine'],
    bestTime: 'Evening aarti.',
    wear: 'Modest clothes. There are about thirty steps up.',
  },
  'bagore-ki-haveli': {
    summary: 'An 18th-century haveli on Gangaur Ghat, now a museum of Mewari life.',
    famousFor: 'The Dharohar folk dance show in its courtyard every evening.',
    dontMiss: ['The mirror rooms', 'The evening dance show'],
    bestTime: 'Visit at five, stay for the show.',
  },
  'ambrai-ghat': {
    summary: 'A lakeside ghat on the west bank with the classic view of City Palace across Pichola.',
    famousFor: 'The best free sunset in Udaipur.',
    dontMiss: ['City Palace lit up after dark'],
    bestTime: 'Sunset and the hour after.',
  },
  'fateh-sagar': {
    summary: 'A lake north of the old city with a long lakeside road.',
    famousFor: 'Evening walks, boat rides and street food along the edge.',
    dontMiss: ['Nehru Garden island by boat'],
    bestTime: 'Evening.',
    eat: ['Corn and chaat at the lakeside stalls'],
  },
  'saheliyon-ki-bari': {
    summary: 'A garden of fountains and lotus pools laid out for the royal ladies.',
    famousFor: 'Its marble elephants and fountains.',
    dontMiss: ['The rain fountain pavilion'],
    bestTime: 'Morning, when it is quiet.',
    familyNote: 'Flat and shaded, easy for everyone.',
  },
  sajjangarh: {
    summary: 'The Monsoon Palace, built on a hilltop in 1884 to watch the monsoon clouds.',
    famousFor: 'The sunset over the lakes of Udaipur.',
    dontMiss: ['Sunset from the terrace'],
    bestTime: 'An hour before sunset.',
    familyNote: 'Vehicles go to the top.',
  },
  'kumbhalgarh-fort': {
    summary: 'A 15th-century hill fort whose outer wall runs for about 36 km.',
    famousFor: 'One of the longest walls in the world and part of the UNESCO Hill Forts of Rajasthan.',
    dontMiss: ['Badal Mahal at the top', 'The wall walk at sunset'],
    bestTime: 'Afternoon, staying for the evening light and sound show.',
    familyNote: 'A long climb to the top palace.',
  },
  ranakpur: {
    summary: 'A 15th-century Jain temple of white marble in a quiet valley.',
    famousFor: 'Its forest of carved pillars, each one different.',
    dontMiss: ['The carved ceiling domes'],
    bestTime: 'Opens to visitors around midday.',
    wear: 'Modest clothes; no leather inside.',
  },
  /* ---------------- Jodhpur ---------------- */
  mehrangarh: {
    summary: 'One of India’s largest forts, founded in 1459 by Rao Jodha on a cliff above the city.',
    famousFor: 'The view over the blue houses of Jodhpur and a superb fort museum.',
    dontMiss: ['Phool Mahal and Sheesh Mahal', 'The palanquin gallery', 'The view from the ramparts'],
    bestTime: 'Morning.',
    familyNote: 'There is a lift from the entrance for those who should not climb.',
  },
  'jaswant-thada': {
    summary: 'A white marble memorial built in 1899 for Maharaja Jaswant Singh II.',
    famousFor: 'Marble so thin it glows in the sun.',
    dontMiss: ['The view of Mehrangarh from the lake terrace'],
    bestTime: 'Late afternoon.',
  },
  'umaid-bhawan': {
    summary: 'Completed in 1943, part royal home, part hotel, part museum.',
    famousFor: 'Art deco palace architecture and the royal vintage cars.',
    dontMiss: ['The vintage car collection'],
    bestTime: 'Afternoon.',
  },
  'toorji-ka-jhalra': {
    summary: 'An 18th-century stepwell near the clock tower, restored and full of cafés around it.',
    famousFor: 'Its honey-coloured carved steps.',
    dontMiss: ['The view from the rooftop cafés'],
    bestTime: 'Late afternoon.',
  },
  'sardar-market': {
    summary: 'The bustling market around Jodhpur’s Ghanta Ghar clock tower.',
    famousFor: 'Spices, bandhej and old-city life.',
    dontMiss: ['The clock tower itself'],
    bestTime: 'Evening.',
    eat: ['Mirchi vada', 'Makhaniya lassi'],
  },
  /* ---------------- Jaisalmer ---------------- */
  'jaisalmer-fort': {
    summary: 'A living fort of golden sandstone founded in 1156 by Rawal Jaisal; families still live inside.',
    famousFor: 'The Golden Fort, part of the UNESCO Hill Forts of Rajasthan.',
    dontMiss: ['The palace museum', 'The Jain temples', 'Sunset from the bastions'],
    bestTime: 'Morning for the palace, sunset for the walls.',
  },
  'patwon-ki-haveli': {
    summary: 'Five merchant havelis built in the 19th century, side by side in one lane.',
    famousFor: 'Stone carved as fine as lace.',
    dontMiss: ['The first haveli’s museum rooms'],
    bestTime: 'Morning.',
  },
  'gadisar-lake': {
    summary: 'A man-made lake with ghats and chhatris, once the town’s water supply.',
    famousFor: 'Its gateway and the reflections at dawn.',
    dontMiss: ['Tilon ki Pol, the gateway'],
    bestTime: 'Sunrise.',
  },
  'sam-dunes': {
    summary: 'Rolling sand dunes about 40 km west of Jaisalmer.',
    famousFor: 'Camel rides and the desert sunset.',
    dontMiss: ['Sunset from the top of a dune'],
    bestTime: 'Late afternoon to dusk.',
    wear: 'A scarf against the sand and a warm layer after dark.',
  },
  kuldhara: {
    summary: 'An abandoned Paliwal village, emptied around the early 19th century.',
    famousFor: 'Its silent streets and the legend of a whole village leaving overnight.',
    dontMiss: ['The restored house at the centre'],
    bestTime: 'Afternoon, on the way to Sam.',
  },
  /* ---------------- Pushkar and Ajmer ---------------- */
  'brahma-temple': {
    summary: 'One of very few temples anywhere dedicated to Lord Brahma.',
    famousFor: 'Pilgrims from all over India.',
    dontMiss: ['The silver turtle on the floor'],
    bestTime: 'Morning.',
    wear: 'Modest clothes. Phones and bags may need to be left outside.',
  },
  'pushkar-ghats': {
    summary: 'Fifty-two bathing ghats around the holy Pushkar Lake.',
    famousFor: 'Prayers at the water’s edge from dawn to dusk.',
    dontMiss: ['Varaha Ghat', 'Gau Ghat at sunset'],
    bestTime: 'Sunrise or sunset.',
    wear: 'Shoes off on the ghats. No photos of people bathing.',
  },
  'pushkar-aarti': {
    summary: 'The evening aarti on the ghats of Pushkar Lake.',
    famousFor: 'Lamps, bells and chanting across the water.',
    dontMiss: ['The lamps floated on the lake'],
    bestTime: 'Just before sunset.',
  },
  'ajmer-dargah': {
    summary: 'The shrine of the Sufi saint Khwaja Moinuddin Chishti, visited by people of every faith.',
    famousFor: 'Qawwali and centuries of devotion.',
    dontMiss: ['Qawwali in the courtyard'],
    bestTime: 'Morning, or Thursday evening for qawwali.',
    wear: 'Heads covered for everyone, modest clothes.',
  },
  /* ---------------- Other cities ---------------- */
  'dilwara-temples': {
    summary: 'Jain temples of the 11th to 13th centuries hidden in the hills of Mount Abu.',
    famousFor: 'Some of the finest marble carving in India.',
    dontMiss: ['The ceiling of Vimal Vasahi'],
    bestTime: 'Opens to visitors around noon.',
    wear: 'Modest clothes. Cameras are not allowed inside.',
  },
  'nakki-lake': {
    summary: 'The lake at the heart of Mount Abu, ringed by hills.',
    famousFor: 'Boating and cool evening walks.',
    dontMiss: ['Toad Rock above the lake'],
    bestTime: 'Evening.',
  },
  junagarh: {
    summary: 'A fort built between 1589 and 1594 by Raja Rai Singh, on the plain rather than a hill.',
    famousFor: 'Some of the richest palace interiors in Rajasthan.',
    dontMiss: ['Anup Mahal’s gold work'],
    bestTime: 'Morning.',
  },
  'karni-mata-deshnoke': {
    summary: 'The temple at Deshnoke where thousands of rats are revered as holy.',
    famousFor: 'A sight unlike any other temple.',
    dontMiss: ['Spotting a white rat, said to bring luck'],
    bestTime: 'Morning.',
    wear: 'Socks, as shoes come off.',
  },
  'vijay-stambh': {
    summary: 'The nine-storey Tower of Victory built by Rana Kumbha inside Chittorgarh Fort.',
    famousFor: 'Chittorgarh, the largest fort in India and a UNESCO site.',
    dontMiss: ['Padmini Palace', 'Gaumukh Kund'],
    bestTime: 'Morning.',
  },
  'ranthambore-safari': {
    summary: 'A jeep or canter safari in Ranthambore National Park.',
    famousFor: 'One of the best places in India to see a wild tiger.',
    dontMiss: ['The morning shift'],
    bestTime: 'Early morning.',
    wear: 'Earth colours, and warm layers in winter.',
    familyNote: 'Children under five may not enjoy the long bumpy ride.',
  },
  'ranthambore-fort': {
    summary: 'A 10th-century fort inside the tiger reserve, part of the UNESCO Hill Forts of Rajasthan.',
    famousFor: 'Trinetra Ganesh temple and views over the park.',
    dontMiss: ['The Ganesh temple'],
    bestTime: 'Morning.',
  },
  'bundi-palace': {
    summary: 'Garh Palace, rising up the hillside above Bundi.',
    famousFor: 'The Chitrashala, rooms of blue and green murals.',
    dontMiss: ['The Chitrashala murals'],
    bestTime: 'Morning.',
  },
  'raniji-ki-baori': {
    summary: 'A deep carved stepwell built in 1699 by Rani Nathavati.',
    famousFor: 'Its carved arches and elephants.',
    dontMiss: ['The carved gateway at the top'],
    bestTime: 'Any time of day.',
  },
  keoladeo: {
    summary: 'Keoladeo National Park, a UNESCO-listed wetland bird sanctuary.',
    famousFor: 'Hundreds of species of birds, many migrating here for the winter.',
    dontMiss: ['A cycle-rickshaw ride with a guide'],
    bestTime: 'Winter mornings.',
  },
  'bhangarh-fort': {
    summary: 'The ruins of a 17th-century town below the Aravalli hills.',
    famousFor: 'Its ghost stories; entry is only between sunrise and sunset.',
    dontMiss: ['The palace ruins at the top'],
    bestTime: 'Morning.',
  },
  'mandawa-havelis': {
    summary: 'The painted havelis of Mandawa, built by merchant families of Shekhawati.',
    famousFor: 'Walls covered in frescoes, an open-air gallery of Rajasthan.',
    dontMiss: ['The frescoes of trains and motorcars'],
    bestTime: 'Morning walk.',
  },
};

export function guideOf(placeId: string): PlaceGuide | null {
  return GUIDES[placeId] ?? null;
}
