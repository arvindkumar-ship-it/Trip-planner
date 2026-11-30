import { allPlaces, cities, COST_RATES, findCity, PHOTO_FILES } from '@raahgir/catalog';
import { config } from '../config';
import type { Database } from '../db';
import type { Budget } from '../draft';
import { HttpError } from '../http';

/**
 * Everything the app learns from free outside services: road routes (OSRM or openrouteservice),
 * weather (Open-Meteo or MET Norway), live traffic on the day of travel (Ola Maps or TomTom),
 * place photos (Wikimedia Commons), hotel prices (LiteAPI) and crowd forecasts (BestTime).
 *
 * Every answer says where it came from (`basis`), so the app can label it honestly: "live"
 * only when a live source answered, "forecast" for a weather forecast, otherwise "typical"
 * or "estimated". When a service is down, has no key or is out of range, the answer falls
 * back to Raahgir's own estimate instead of failing.
 */

export interface Point {
  lat: number;
  lng: number;
}

/* --------------------------------- cache --------------------------------- */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function cached<T>(db: Database, key: string): T | undefined {
  const row = db.one<{ value_json: string; expires_at: number }>('SELECT value_json, expires_at FROM geo_cache WHERE key = ?', [key]);
  if (!row || Number(row.expires_at) <= Date.now()) return undefined;
  try {
    return JSON.parse(row.value_json) as T;
  } catch {
    return undefined;
  }
}

function remember(db: Database, key: string, value: unknown, ttlMs: number): void {
  db.run('INSERT INTO geo_cache (key, value_json, expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, expires_at = excluded.expires_at', [
    key,
    JSON.stringify(value),
    Date.now() + ttlMs,
  ]);
  if (Math.random() < 0.01) db.run('DELETE FROM geo_cache WHERE expires_at <= ?', [Date.now()]);
}

/** One outside request: identified, time-limited, and never trusted to be well formed. */
async function fetchJson(url: string, init: RequestInit = {}, timeoutMs = 8000): Promise<unknown> {
  if (config.geo.offline) throw new Error('offline');
  const response = await fetch(url, {
    ...init,
    headers: { 'User-Agent': config.geo.userAgent, Accept: 'application/json', ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  return response.json();
}

const round = (value: number, places = 5) => Math.round(value * 10 ** places) / 10 ** places;
const pointKey = (point: Point) => `${round(point.lat, 4)},${round(point.lng, 4)}`;

export function parsePoint(value: unknown, field: string): Point {
  if (!value || typeof value !== 'object') throw new HttpError(400, `${field} must be a point.`);
  const { lat, lng } = value as Record<string, unknown>;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new HttpError(400, `${field} must have a lat and lng.`);
  }
  return { lat, lng };
}

/** "26.92,75.82" from a query string. */
export function parsePointText(value: string | null, field: string): Point {
  const [lat, lng] = (value ?? '').split(',').map(Number);
  return parsePoint({ lat, lng }, field);
}

const KM_PER_DEGREE = 111.32;
export function distanceKm(a: Point, b: Point): number {
  const dLat = (a.lat - b.lat) * KM_PER_DEGREE;
  const dLng = (a.lng - b.lng) * KM_PER_DEGREE * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot(dLat, dLng);
}

/* --------------------------------- roads --------------------------------- */

export type Profile = 'driving' | 'walking';

export interface RoadRoute {
  /** [lng, lat] pairs, as GeoJSON and MapLibre expect. */
  coordinates: Array<[number, number]>;
  km: number;
  /** Travel time with no traffic, from the routing engine. */
  minutes: number;
  /** "road" when a routing engine drew it along real roads; "straight" is a fallback line. */
  basis: 'road' | 'straight';
  source: 'osrm' | 'openrouteservice' | 'none';
}

const ROUTE_TTL = 30 * DAY;

/** The road route through `points` in order. Falls back to straight lines (and says so) when routing is unreachable. */
export async function routeOf(db: Database, points: Point[], profile: Profile = 'driving'): Promise<RoadRoute> {
  if (points.length < 2) throw new HttpError(400, 'A route needs at least two points.');
  const key = `route:${profile}:${points.map(pointKey).join(';')}`;
  const hit = cached<RoadRoute>(db, key);
  if (hit) return hit;

  let route: RoadRoute | null = null;
  try {
    route = config.geo.orsKey ? await orsRoute(points, profile) : await osrmRoute(points, profile);
  } catch (error) {
    console.warn(`routing fell back to straight lines: ${(error as Error).message}`);
  }
  if (route) {
    remember(db, key, route, ROUTE_TTL);
    return route;
  }
  return straightRoute(points, profile);
}

function straightRoute(points: Point[], profile: Profile): RoadRoute {
  let km = 0;
  for (let index = 1; index < points.length; index++) km += distanceKm(points[index - 1]!, points[index]!);
  // Roads wind: about 1.3 times the straight line in Rajasthan's cities and highways.
  const roadKm = km * 1.3;
  const speed = profile === 'walking' ? 4.5 : roadKm > 40 ? 55 : 22;
  return { coordinates: points.map((point) => [point.lng, point.lat]), km: Math.round(roadKm * 10) / 10, minutes: Math.round((roadKm / speed) * 60), basis: 'straight', source: 'none' };
}

async function osrmRoute(points: Point[], profile: Profile): Promise<RoadRoute> {
  const base = profile === 'walking' ? config.geo.walkingUrl : config.geo.routingUrl;
  const mode = profile === 'walking' ? 'foot' : 'driving';
  const path = points.map((point) => `${round(point.lng)},${round(point.lat)}`).join(';');
  const json = (await fetchJson(`${base}/route/v1/${mode}/${path}?overview=full&geometries=geojson&steps=false`)) as {
    code?: string;
    routes?: Array<{ distance: number; duration: number; geometry: { coordinates: Array<[number, number]> } }>;
  };
  const best = json.routes?.[0];
  if (json.code !== 'Ok' || !best || !Array.isArray(best.geometry?.coordinates)) throw new Error(`OSRM answered ${json.code ?? 'nothing'}`);
  return {
    coordinates: simplify(best.geometry.coordinates),
    km: Math.round(best.distance / 100) / 10,
    minutes: Math.round(best.duration / 60),
    basis: 'road',
    source: 'osrm',
  };
}

async function orsRoute(points: Point[], profile: Profile): Promise<RoadRoute> {
  const mode = profile === 'walking' ? 'foot-walking' : 'driving-car';
  const json = (await fetchJson(`${config.geo.orsUrl}/v2/directions/${mode}/geojson`, {
    method: 'POST',
    headers: { Authorization: config.geo.orsKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ coordinates: points.map((point) => [point.lng, point.lat]) }),
  })) as { features?: Array<{ geometry: { coordinates: Array<[number, number]> }; properties: { summary: { distance: number; duration: number } } }> };
  const best = json.features?.[0];
  if (!best) throw new Error('openrouteservice found no route');
  return {
    coordinates: simplify(best.geometry.coordinates),
    km: Math.round(best.properties.summary.distance / 100) / 10,
    minutes: Math.round(best.properties.summary.duration / 60),
    basis: 'road',
    source: 'openrouteservice',
  };
}

/** Drops points closer than ~15 m to the last kept one: a 600 km drive stays a few thousand points. */
function simplify(coordinates: Array<[number, number]>): Array<[number, number]> {
  if (coordinates.length < 500) return coordinates.map(([lng, lat]) => [round(lng), round(lat)]);
  const kept: Array<[number, number]> = [];
  let last: [number, number] | null = null;
  for (const [lng, lat] of coordinates) {
    if (!last || Math.abs(lng - last[0]) + Math.abs(lat - last[1]) > 0.00015) {
      last = [round(lng), round(lat)];
      kept.push(last);
    }
  }
  const end = coordinates[coordinates.length - 1]!;
  kept.push([round(end[0]), round(end[1])]);
  return kept;
}

/* -------------------------------- traffic -------------------------------- */

export interface TrafficEstimate {
  minutes: number;
  /** Extra minutes over a clear road. */
  delayMinutes: number;
  basis: 'live' | 'typical';
  source: 'ola-maps' | 'tomtom' | 'typical-curve';
  note: string;
}

/**
 * How much slower a car moves at each hour than on a clear road, for a drive with no city given. A typical
 * weekday curve, not a measurement: morning school-and-office traffic, a midday plateau and the
 * evening peak, worst in Jaipur's walled city and on the Amer road.
 */
const TYPICAL_SLOWDOWN = [0.9, 0.9, 0.9, 0.9, 0.9, 0.95, 1.0, 1.1, 1.3, 1.4, 1.3, 1.2, 1.2, 1.2, 1.2, 1.2, 1.25, 1.4, 1.5, 1.45, 1.3, 1.15, 1.0, 0.95];

const istNow = () => new Date(Date.now() + 5.5 * HOUR);
export const todayInIndia = () => istNow().toISOString().slice(0, 10);

/**
 * Drive time from `from` to `to` leaving at `hour` (0..23) on `date`. Live traffic is asked for
 * only when the drive is today and a key is set: Ola Maps first (built for Indian roads), then
 * TomTom. Any other day gets the typical curve on top of the clear-road time.
 */
export async function trafficOf(db: Database, from: Point, to: Point, date: string, hour: number, clearMinutes?: number, cityId?: string): Promise<TrafficEstimate> {
  const base = clearMinutes ?? (await routeOf(db, [from, to])).minutes;
  // A city's own curve (catalogue) when the drive is inside one city; the state-wide curve otherwise.
  const curve = (cityId && findCity(cityId)?.traffic) || TYPICAL_SLOWDOWN;
  const slowdown = curve[Math.max(0, Math.min(23, Math.round(hour)))] ?? 1.2;
  const typical: TrafficEstimate = {
    minutes: Math.round(base * slowdown),
    delayMinutes: Math.max(0, Math.round(base * (slowdown - 1))),
    basis: 'typical',
    source: 'typical-curve',
    note: 'Typical traffic for this hour, not live.',
  };
  if (date !== todayInIndia() || (!config.geo.olaMapsKey && !config.geo.tomtomKey)) return typical;

  const key = `traffic:${pointKey(from)}:${pointKey(to)}:${date}:${Math.floor(Date.now() / (10 * 60_000))}`;
  const hit = cached<TrafficEstimate>(db, key);
  if (hit) return hit;
  try {
    const live = config.geo.olaMapsKey ? await olaTraffic(from, to, base) : await tomtomTraffic(from, to);
    remember(db, key, live, 10 * 60_000);
    return live;
  } catch (error) {
    console.warn(`live traffic unavailable: ${(error as Error).message}`);
    return typical;
  }
}

async function olaTraffic(from: Point, to: Point, clearMinutes: number): Promise<TrafficEstimate> {
  const query = new URLSearchParams({ origin: `${from.lat},${from.lng}`, destination: `${to.lat},${to.lng}`, api_key: config.geo.olaMapsKey });
  const json = (await fetchJson(`https://api.olamaps.io/routing/v1/directions?${query}`, { method: 'POST', headers: { 'X-Request-Id': `rg-${Date.now()}` } })) as {
    routes?: Array<{ legs?: Array<{ duration?: number }> }>;
  };
  const seconds = json.routes?.[0]?.legs?.reduce((sum, leg) => sum + (leg.duration ?? 0), 0);
  if (!seconds) throw new Error('Ola Maps found no route');
  const minutes = Math.round(seconds / 60);
  return { minutes, delayMinutes: Math.max(0, minutes - clearMinutes), basis: 'live', source: 'ola-maps', note: 'Live traffic from Ola Maps.' };
}

async function tomtomTraffic(from: Point, to: Point): Promise<TrafficEstimate> {
  const json = (await fetchJson(
    `https://api.tomtom.com/routing/1/calculateRoute/${from.lat},${from.lng}:${to.lat},${to.lng}/json?traffic=true&travelMode=car&key=${encodeURIComponent(config.geo.tomtomKey)}`,
  )) as { routes?: Array<{ summary?: { travelTimeInSeconds?: number; trafficDelayInSeconds?: number } }> };
  const summary = json.routes?.[0]?.summary;
  if (!summary?.travelTimeInSeconds) throw new Error('TomTom found no route');
  return {
    minutes: Math.round(summary.travelTimeInSeconds / 60),
    delayMinutes: Math.round((summary.trafficDelayInSeconds ?? 0) / 60),
    basis: 'live',
    source: 'tomtom',
    note: 'Live traffic from TomTom.',
  };
}

/* -------------------------------- weather -------------------------------- */

export interface DayWeather {
  date: string;
  maxC: number;
  minC: number;
  /** Chance of rain, 0..100. */
  rainChance: number;
  summary: string;
  basis: 'forecast' | 'typical';
}

export interface WeatherAnswer {
  days: DayWeather[];
  source: 'open-meteo' | 'met-norway' | 'climate';
  attribution: string | null;
}

/** Typical daily max and min °C by month for the plains of Rajasthan (Jaipur). Mount Abu runs about 7 °C cooler. */
const CLIMATE: Array<[number, number, number]> = [
  // [max, min, rain chance]
  [22, 8, 5], [26, 11, 5], [32, 16, 5], [37, 22, 5], [40, 26, 10], [39, 28, 35],
  [34, 26, 65], [32, 25, 60], [33, 24, 35], [33, 19, 5], [29, 13, 5], [24, 9, 5],
];
const COOLER_CITIES: Record<string, number> = { 'mount-abu': 7 };

function typicalDay(date: string, cityId?: string): DayWeather {
  const month = Number(date.slice(5, 7)) - 1;
  const [max, min, rain] = CLIMATE[month] ?? CLIMATE[0]!;
  const cooler = (cityId && COOLER_CITIES[cityId]) || 0;
  const monthName = new Date(`${date}T00:00:00Z`).toLocaleString('en-IN', { month: 'long', timeZone: 'UTC' });
  return { date, maxC: max - cooler, minC: min - cooler, rainChance: rain, summary: `Typical for ${monthName}`, basis: 'typical' };
}

const WMO: Record<number, string> = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy', 45: 'Fog', 48: 'Fog', 51: 'Drizzle', 53: 'Drizzle', 55: 'Drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 80: 'Showers', 81: 'Showers', 82: 'Heavy showers', 95: 'Thunderstorm', 96: 'Thunderstorm', 99: 'Thunderstorm',
};

/** Weather for each date: a forecast within the provider's range (16 days for Open-Meteo, 9 for MET Norway), the typical month otherwise. */
export async function weatherOf(db: Database, point: Point, dates: string[], cityId?: string): Promise<WeatherAnswer> {
  const provider = config.geo.weather;
  const key = `weather:${provider}:${pointKey(point)}:${todayInIndia()}`;
  let forecast = cached<DayWeather[]>(db, key);
  if (!forecast) {
    try {
      forecast = provider === 'metno' ? await metNorway(point) : await openMeteo(point);
      remember(db, key, forecast, 3 * HOUR);
    } catch (error) {
      console.warn(`weather forecast unavailable: ${(error as Error).message}`);
      forecast = [];
    }
  }
  const byDate = new Map(forecast.map((day) => [day.date, day]));
  const days = dates.map((date) => byDate.get(date) ?? typicalDay(date, cityId));
  const anyForecast = days.some((day) => day.basis === 'forecast');
  return {
    days,
    source: anyForecast ? (provider === 'metno' ? 'met-norway' : 'open-meteo') : 'climate',
    attribution: anyForecast ? (provider === 'metno' ? 'Weather data from MET Norway' : 'Weather data by Open-Meteo.com') : null,
  };
}

async function openMeteo(point: Point): Promise<DayWeather[]> {
  const query = new URLSearchParams({
    latitude: String(round(point.lat, 3)),
    longitude: String(round(point.lng, 3)),
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code',
    timezone: 'Asia/Kolkata',
    forecast_days: '16',
  });
  const json = (await fetchJson(`https://api.open-meteo.com/v1/forecast?${query}`)) as {
    daily?: { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: Array<number | null>; weather_code: number[] };
  };
  const daily = json.daily;
  if (!daily?.time) throw new Error('Open-Meteo sent no days');
  return daily.time.map((date, index) => ({
    date,
    maxC: Math.round(daily.temperature_2m_max[index] ?? 0),
    minC: Math.round(daily.temperature_2m_min[index] ?? 0),
    rainChance: Math.round(daily.precipitation_probability_max[index] ?? 0),
    summary: WMO[daily.weather_code[index] ?? 0] ?? 'Mixed',
    basis: 'forecast' as const,
  }));
}

async function metNorway(point: Point): Promise<DayWeather[]> {
  const json = (await fetchJson(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${round(point.lat, 3)}&lon=${round(point.lng, 3)}`)) as {
    properties?: { timeseries?: Array<{ time: string; data: { instant: { details: { air_temperature: number } }; next_1_hours?: { details?: { precipitation_amount?: number }; summary?: { symbol_code?: string } } } }> };
  };
  const series = json.properties?.timeseries ?? [];
  const days = new Map<string, { max: number; min: number; wet: number; hours: number; symbol: string }>();
  for (const entry of series) {
    const date = new Date(Date.parse(entry.time) + 5.5 * HOUR).toISOString().slice(0, 10);
    const temperature = entry.data.instant.details.air_temperature;
    const day = days.get(date) ?? { max: -99, min: 99, wet: 0, hours: 0, symbol: '' };
    day.max = Math.max(day.max, temperature);
    day.min = Math.min(day.min, temperature);
    day.hours++;
    if ((entry.data.next_1_hours?.details?.precipitation_amount ?? 0) > 0.1) day.wet++;
    if (!day.symbol && entry.time.includes('T06:')) day.symbol = entry.data.next_1_hours?.summary?.symbol_code ?? '';
    days.set(date, day);
  }
  return [...days].map(([date, day]) => ({
    date,
    maxC: Math.round(day.max),
    minC: Math.round(day.min),
    rainChance: Math.min(100, Math.round((day.wet / Math.max(1, day.hours)) * 100 * 2)),
    summary: day.symbol.includes('rain') ? 'Rain' : day.symbol.includes('cloud') ? 'Cloudy' : 'Clear',
    basis: 'forecast' as const,
  }));
}

/* -------------------------------- photos --------------------------------- */

export interface PlacePhoto {
  placeId: string;
  url: string;
  width: number;
  height: number;
  /** The Commons page, where the photo's full credit and licence live. */
  page: string;
  author: string;
  license: string;
  /** True when someone at Raahgir chose this photo; false when Commons search found it. */
  chosen: boolean;
}

const stripHtml = (value: string | undefined) => (value ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
const FREE_LICENSES = /^(cc0|cc by|cc-by|public domain|pd|fal|free art|gfdl)/i;

/** A photo for each place: the hand-picked Commons file, or the best freely licensed Commons search result. */
export async function photosOf(db: Database, placeIds: string[], width = 1200): Promise<PlacePhoto[]> {
  const size = width <= 640 ? 640 : width <= 1200 ? 1200 : 1920;
  const results: PlacePhoto[] = [];
  for (const placeId of placeIds.slice(0, 40)) {
    const place = allPlaces.get(placeId);
    if (!place) continue;
    const key = `photo:${placeId}:${size}`;
    const hit = cached<PlacePhoto | { none: true }>(db, key);
    if (hit) {
      if (!('none' in hit)) results.push(hit);
      continue;
    }
    try {
      const chosen = PHOTO_FILES[placeId];
      const cityName = cities.find((city) => city.places.includes(place))?.name ?? 'Rajasthan';
      const photo = chosen ? await commonsFile(chosen, size) : await commonsSearch(`${place.name} ${cityName}`, size);
      if (photo) {
        const answer = { ...photo, placeId, chosen: Boolean(chosen) };
        remember(db, key, answer, 30 * DAY);
        results.push(answer);
      } else {
        remember(db, key, { none: true }, 7 * DAY);
      }
    } catch (error) {
      console.warn(`photo lookup failed for ${placeId}: ${(error as Error).message}`);
    }
  }
  return results;
}

type CommonsPage = {
  title: string;
  imageinfo?: Array<{
    thumburl?: string;
    thumbwidth?: number;
    thumbheight?: number;
    descriptionurl?: string;
    width?: number;
    height?: number;
    mime?: string;
    extmetadata?: Record<string, { value?: string }>;
  }>;
};

function commonsPhoto(page: CommonsPage | undefined): Omit<PlacePhoto, 'placeId' | 'chosen'> | null {
  const info = page?.imageinfo?.[0];
  if (!info?.thumburl || !info.mime?.startsWith('image/jpeg')) return null;
  const license = stripHtml(info.extmetadata?.LicenseShortName?.value) || 'See Commons';
  if (!FREE_LICENSES.test(license)) return null;
  return {
    url: info.thumburl,
    width: info.thumbwidth ?? info.width ?? 0,
    height: info.thumbheight ?? info.height ?? 0,
    page: info.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(page!.title)}`,
    author: stripHtml(info.extmetadata?.Artist?.value) || 'Wikimedia Commons contributor',
    license,
  };
}

const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';

async function commonsFile(file: string, width: number) {
  const query = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', titles: `File:${file}`, prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: String(width), origin: '*' });
  const json = (await fetchJson(`${COMMONS_API}?${query}`)) as { query?: { pages?: CommonsPage[] } };
  return commonsPhoto(json.query?.pages?.[0]);
}

async function commonsSearch(text: string, width: number) {
  const query = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    generator: 'search',
    gsrsearch: `${text} filetype:bitmap`,
    gsrnamespace: '6',
    gsrlimit: '8',
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiurlwidth: String(width),
    origin: '*',
  });
  const json = (await fetchJson(`${COMMONS_API}?${query}`)) as { query?: { pages?: Array<CommonsPage & { index?: number }> } };
  const pages = (json.query?.pages ?? []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  // Landscape photos of a decent size read best on cards; skip maps, logos and tiny scans.
  for (const page of pages) {
    const info = page.imageinfo?.[0];
    if (!info || (info.width ?? 0) < 1200 || (info.width ?? 0) < (info.height ?? 0) * 1.1) continue;
    if (/map|logo|plan|diagram|stamp|coin/i.test(page.title)) continue;
    const photo = commonsPhoto(page);
    if (photo) return photo;
  }
  return null;
}

/* -------------------------------- hotels --------------------------------- */

export interface HotelOffer {
  id: string;
  name: string;
  stars: number | null;
  lat: number | null;
  lng: number | null;
  address: string | null;
  /** Lowest total for the stay, in rupees. */
  totalInr: number | null;
  perNightInr: number | null;
  refundable: boolean | null;
  photo: string | null;
}

export interface HotelAnswer {
  basis: 'live' | 'estimated';
  source: 'liteapi' | 'raahgir-estimate';
  nights: number;
  rooms: number;
  /** For "estimated": the nightly range per room Raahgir plans with for this budget. */
  nightlyInr: [number, number];
  offers: HotelOffer[];
  note: string;
}

const BUDGET_FACTOR: Record<Budget, [number, number]> = { simple: [0.6, 0.85], comfortable: [1, 1], luxury: [2.2, 4] };

const nightsBetween = (checkin: string, checkout: string) => Math.max(1, Math.round((Date.parse(checkout) - Date.parse(checkin)) / DAY));

/** Hotels near a city's base. Live prices from LiteAPI when a key is set; otherwise the planner's own nightly range. */
export async function hotelsOf(db: Database, cityId: string, checkin: string, checkout: string, adults: number, budget: Budget): Promise<HotelAnswer> {
  const city = findCity(cityId);
  if (!city) throw new HttpError(404, 'Unknown city.');
  const nights = nightsBetween(checkin, checkout);
  const rooms = Math.max(1, Math.ceil(adults / COST_RATES.peoplePerRoom));
  const [lowFactor, highFactor] = BUDGET_FACTOR[budget];
  const nightlyInr: [number, number] = [Math.round((COST_RATES.roomNightInr.low * lowFactor) / 100) * 100, Math.round((COST_RATES.roomNightInr.high * highFactor) / 100) * 100];
  const estimate: HotelAnswer = {
    basis: 'estimated',
    source: 'raahgir-estimate',
    nights,
    rooms,
    nightlyInr,
    offers: [],
    note: `About ₹${nightlyInr[0].toLocaleString('en-IN')}–${nightlyInr[1].toLocaleString('en-IN')} a room a night for a ${budget} stay in ${city.name}. An estimate, not a live price.`,
  };
  if (!config.geo.liteApiKey) return estimate;

  const key = `hotels:${cityId}:${checkin}:${checkout}:${adults}:${budget}`;
  const hit = cached<HotelAnswer>(db, key);
  if (hit) return hit;
  try {
    const headers = { 'X-API-Key': config.geo.liteApiKey, 'Content-Type': 'application/json' };
    const listQuery = new URLSearchParams({ countryCode: 'IN', latitude: String(city.defaultBase.lat), longitude: String(city.defaultBase.lng), radius: '6000', limit: '30' });
    const list = (await fetchJson(`https://api.liteapi.travel/v3.0/data/hotels?${listQuery}`, { headers })) as {
      data?: Array<{ id: string; name: string; stars?: number; latitude?: number; longitude?: number; address?: string; main_photo?: string }>;
    };
    const hotels = (list.data ?? []).filter((hotel) => {
      const stars = hotel.stars ?? 3;
      return budget === 'luxury' ? stars >= 4 : budget === 'simple' ? stars <= 3 : stars >= 3 && stars <= 4;
    });
    if (hotels.length === 0) return estimate;
    const rates = (await fetchJson(
      'https://api.liteapi.travel/v3.0/hotels/rates',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ hotelIds: hotels.slice(0, 20).map((hotel) => hotel.id), checkin, checkout, currency: 'INR', guestNationality: 'IN', occupancies: Array.from({ length: rooms }, () => ({ adults: Math.max(1, Math.ceil(adults / rooms)) })) }),
      },
      12_000,
    )) as { data?: Array<{ hotelId: string; roomTypes?: Array<{ offerRetailRate?: { amount?: number }; rates?: Array<{ cancellationPolicies?: { refundableTag?: string } }> }> }> };
    const offers: HotelOffer[] = (rates.data ?? [])
      .map((rate): HotelOffer | null => {
        const hotel = hotels.find((entry) => entry.id === rate.hotelId);
        const cheapest = (rate.roomTypes ?? []).reduce<{ amount: number; refundable: boolean | null } | null>((best, room) => {
          const amount = room.offerRetailRate?.amount;
          if (!amount || (best && best.amount <= amount)) return best;
          return { amount, refundable: room.rates?.[0]?.cancellationPolicies?.refundableTag === 'RFN' };
        }, null);
        if (!hotel || !cheapest) return null;
        return {
          id: hotel.id,
          name: hotel.name,
          stars: hotel.stars ?? null,
          lat: hotel.latitude ?? null,
          lng: hotel.longitude ?? null,
          address: hotel.address ?? null,
          totalInr: Math.round(cheapest.amount),
          perNightInr: Math.round(cheapest.amount / nights),
          refundable: cheapest.refundable,
          photo: hotel.main_photo ?? null,
        };
      })
      .filter((offer): offer is HotelOffer => offer !== null)
      .sort((a, b) => (a.totalInr ?? 0) - (b.totalInr ?? 0))
      .slice(0, 6);
    if (offers.length === 0) return estimate;
    const answer: HotelAnswer = { basis: 'live', source: 'liteapi', nights, rooms, nightlyInr, offers, note: 'Live prices from LiteAPI, checked a moment ago. Taxes may be extra.' };
    remember(db, key, answer, 6 * HOUR);
    return answer;
  } catch (error) {
    console.warn(`hotel prices unavailable: ${(error as Error).message}`);
    return estimate;
  }
}

/* -------------------------------- crowds --------------------------------- */

export interface CrowdAnswer {
  placeId: string;
  /** Busyness 0..100 for each hour 0..23 of that weekday. */
  hours: number[];
  basis: 'forecast' | 'typical';
  source: 'besttime' | 'raahgir';
}

/** BestTime forecasts for the most-visited places only (they cost credits); Raahgir's own typical curve otherwise. */
export async function crowdOf(db: Database, placeId: string, date: string): Promise<CrowdAnswer> {
  const place = allPlaces.get(placeId);
  if (!place) throw new HttpError(404, 'Unknown place.');
  const typical: CrowdAnswer = { placeId, hours: place.crowd.map((value) => Math.round(value * 100)), basis: 'typical', source: 'raahgir' };
  if (!config.geo.bestTimeKey || (place.popularity ?? 0) < 0.8) return typical;
  const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7; // BestTime: 0 = Monday
  const key = `crowd:${placeId}`;
  let week = cached<number[][]>(db, key);
  if (!week) {
    try {
      const cityName = cities.find((city) => city.places.includes(place))?.name ?? 'Rajasthan';
      const query = new URLSearchParams({ api_key_private: config.geo.bestTimeKey, venue_name: place.name, venue_address: `${place.area}, ${cityName}, Rajasthan, India` });
      const json = (await fetchJson(`https://besttime.app/api/v1/forecasts?${query}`, { method: 'POST' }, 20_000)) as { analysis?: Array<{ day_raw?: number[] }> };
      week = (json.analysis ?? []).map((day) => day.day_raw ?? []);
      if (week.length !== 7) throw new Error('BestTime sent no week');
      remember(db, key, week, 14 * DAY);
    } catch (error) {
      console.warn(`crowd forecast unavailable for ${placeId}: ${(error as Error).message}`);
      return typical;
    }
  }
  // BestTime's day_raw starts at 6 am; rotate it so index 0 is midnight.
  const raw = week[weekday] ?? [];
  if (raw.length !== 24) return typical;
  const hours = Array.from({ length: 24 }, (_, hour) => raw[(hour - 6 + 24) % 24] ?? 0);
  return { placeId, hours, basis: 'forecast', source: 'besttime' };
}
