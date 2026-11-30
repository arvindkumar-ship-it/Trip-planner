import type { LatLng } from '../api';

/**
 * The railway station a family arriving by train is met at, for the cities most trips begin in.
 * Positions are the station forecourts as mapped on OpenStreetMap, to about a hundred metres.
 * Cities not listed are met at the hotel.
 */
export const STATIONS: Record<string, LatLng & { name: string }> = {
  jaipur: { name: 'Jaipur Junction', lat: 26.9196, lng: 75.7878 },
  udaipur: { name: 'Udaipur City station', lat: 24.5663, lng: 73.7073 },
  jodhpur: { name: 'Jodhpur Junction', lat: 26.2845, lng: 73.0226 },
  'pushkar-ajmer': { name: 'Ajmer Junction', lat: 26.4563, lng: 74.6373 },
};

/** A family from outside Rajasthan arrives by train or air; one from inside is picked up at home. */
export const arrivesByTrain = (origin: string | null | undefined, firstCityName: string) => Boolean(origin) && !new RegExp(firstCityName.split(/[ ,]/)[0]!, 'i').test(origin ?? '');
