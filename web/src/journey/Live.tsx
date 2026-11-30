import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type CitySummary, type LatLng, type LiveStatus, type MapDayData, type PlacePhoto, type TrafficEstimate, type Traveller } from '../api';
import { MapView, type MapLine, type MapMarker } from '../components/MapView';
import { MapFrame } from '../components/MapFrame';
import { legsOfDay } from './Journey';
import { Basis, Framed } from './Chrome';
import { clockOf, duration, indiaNow, initialsOf, km, longDate, memberInk, minutesOf, useWeather, weatherLine } from './lib';
import { useRoads } from './roads';
import { nextStop } from './timeline';

interface MyFix extends LatLng {
  accuracy: number;
  heading: number | null;
  speed: number | null;
}

const REPORT_EVERY_MS = 15_000;
const REPORT_IF_MOVED_KM = 0.025;
const STALE_MS = 3 * 60_000;

/**
 * Live trip day, like a navigation app for the whole family: each phone that joins shares where
 * it is (only with this trip, only while the owner has live sharing on, forgotten at midnight),
 * the map follows you in 3D, and the next stop shows how long the drive is and when to leave.
 * The drive time is live traffic where a live source is set up for the server, typical otherwise,
 * and says which.
 */
export function Live({
  day,
  isToday,
  city,
  photos,
  travellers,
  tripId,
  shareToken,
  canStart,
  onOpen,
}: {
  day: MapDayData;
  isToday: boolean;
  city: CitySummary | undefined;
  photos: Map<string, PlacePhoto | null>;
  travellers: Traveller[];
  tripId?: string;
  shareToken?: string;
  canStart: boolean;
  onOpen: (id: string) => void;
}) {
  const scope = tripId ?? shareToken ?? 'trip';
  const base = tripId ? `/api/trips/${tripId}/live` : `/api/share/${encodeURIComponent(shareToken ?? '')}/live`;
  const [status, setStatus] = useState<LiveStatus>({ live: false, until: null, positions: [] });
  const [me, setMe] = useState<string>(() => localStorage.getItem(`raahgir.live.me.${scope}`) ?? '');
  const [sharing, setSharing] = useState(false);
  const [fix, setFix] = useState<MyFix | null>(null);
  const [follow, setFollow] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [eta, setEta] = useState<TrafficEstimate | null>(null);
  const [now, setNow] = useState(indiaNow().minutes);
  const lastSent = useRef<{ at: number; fix: MyFix } | null>(null);
  const weather = useWeather(city?.defaultBase ?? null, [day.date], city?.id);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(indiaNow().minutes), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Positions: an event stream, or asking every few seconds if a proxy holds the stream back.
  useEffect(() => {
    let closed = false;
    let poll: number | null = null;
    const startPolling = () => {
      if (poll !== null || closed) return;
      const ask = () => {
        const call = tripId ? api.liveStatus(tripId) : api.sharedLiveStatus(shareToken ?? '');
        call.then((answer) => !closed && setStatus(answer)).catch(() => undefined);
      };
      ask();
      poll = window.setInterval(ask, 8000);
    };
    let source: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      source = new EventSource(`${base}/stream`, { withCredentials: true });
      source.addEventListener('positions', (event) => {
        try {
          setStatus(JSON.parse((event as MessageEvent<string>).data) as LiveStatus);
        } catch {
          // A malformed event is skipped; the next one replaces it.
        }
      });
      source.addEventListener('ended', () => {
        source?.close();
        startPolling();
      });
      source.onerror = () => {
        source?.close();
        startPolling();
      };
    } else startPolling();
    return () => {
      closed = true;
      source?.close();
      if (poll !== null) window.clearInterval(poll);
    };
  }, [base, tripId, shareToken]);

  // My position, sent to the trip while I share it.
  useEffect(() => {
    if (!sharing) return;
    if (!('geolocation' in navigator)) {
      setError('This browser cannot share its location.');
      setSharing(false);
      return;
    }
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        const next: MyFix = { lat: position.coords.latitude, lng: position.coords.longitude, accuracy: position.coords.accuracy, heading: position.coords.heading, speed: position.coords.speed };
        setFix(next);
        setError(null);
        const previous = lastSent.current;
        if (me && status.live && (!previous || Date.now() - previous.at > REPORT_EVERY_MS || km(previous.fix, next) > REPORT_IF_MOVED_KM)) {
          lastSent.current = { at: Date.now(), fix: next };
          const body = { memberKey: me, lat: next.lat, lng: next.lng, accuracy: Math.round(next.accuracy), heading: next.heading === null || Number.isNaN(next.heading) ? null : next.heading, speed: next.speed === null || Number.isNaN(next.speed) ? null : next.speed };
          (tripId ? api.liveReport(tripId, body) : api.sharedLiveReport(shareToken ?? '', body)).catch((failure: Error) => setError(failure.message));
        }
      },
      (failure) => {
        setError(failure.code === failure.PERMISSION_DENIED ? 'Location is blocked for this site. Allow it in the browser’s settings to share where you are.' : 'Your phone could not find its position. Try near a window or outdoors.');
        setSharing(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [sharing, me, status.live, tripId, shareToken]);

  const next = isToday ? nextStop(day, now) : day.stops.find((stop) => !stop.rest) ? { stop: day.stops.find((stop) => !stop.rest)!, index: 0, here: false } : null;
  const anchor: LatLng | null = fix ?? status.positions[0] ?? null;

  // The drive to the next stop from where you are: live traffic on the day if the server has a source.
  const etaKey = next && anchor ? `${next.stop.id}:${anchor.lat.toFixed(3)},${anchor.lng.toFixed(3)}:${Math.floor(now / 2)}` : '';
  useEffect(() => {
    if (!next || !anchor || next.here) {
      setEta(null);
      return;
    }
    let live = true;
    api
      .traffic(anchor, next.stop, isToday ? indiaNow().date : day.date, Math.floor((isToday ? now : minutesOf(next.stop.start) - next.stop.travelMinutes) / 60), undefined, city?.id)
      .then((answer) => live && setEta(answer))
      .catch(() => live && setEta(null));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etaKey]);

  const roads = useRoads(day.segments.map((segment) => [segment.from, segment.to]));
  const legs = useMemo(() => legsOfDay(day), [day]);
  const lines: MapLine[] = useMemo(
    () => legs.map((leg) => ({ id: `seg-${leg.index}`, coordinates: roads[leg.index]?.coordinates ?? [], style: leg.style, color: leg.style === 'return' ? undefined : leg.colour, faded: Boolean(next && leg.stopId && leg.stopId !== next.stop.id) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [roads, legs, next?.stop.id],
  );
  const colourOf = (key: string) => memberInk(Math.max(0, travellers.findIndex((traveller) => traveller.key === key)));
  const markers: MapMarker[] = [
    ...day.stops.filter((stop) => !stop.rest).map((stop) => ({ id: `stop-${stop.id}`, kind: 'photo' as const, lat: stop.lat, lng: stop.lng, title: `${stop.name}, ${stop.start}`, photoUrl: photos.get(stop.id)?.url ?? null, size: next?.stop.id === stop.id ? 50 : 36, active: next?.stop.id === stop.id, onClick: () => onOpen(stop.id) })),
    ...status.positions
      .filter((position) => !(sharing && position.memberKey === me))
      .map((position) => ({ id: `p-${position.memberKey}`, kind: 'person' as const, lat: position.lat, lng: position.lng, title: `${position.name}, ${clockOf(Math.round((Date.parse(position.at) + 5.5 * 3_600_000) / 60_000) % 1440)}`, label: initialsOf(position.name), color: colourOf(position.memberKey), stale: Date.now() - Date.parse(position.at) > STALE_MS })),
    ...(fix ? [{ id: 'me', kind: 'me' as const, lat: fix.lat, lng: fix.lng, title: 'You', label: initialsOf(travellers.find((traveller) => traveller.key === me)?.name ?? 'You'), color: colourOf(me) }] : []),
  ];
  const camera = follow && fix ? { lat: fix.lat, lng: fix.lng, zoom: fix.speed && fix.speed > 8 ? 14 : 16.5, bearing: fix.heading && !Number.isNaN(fix.heading) ? fix.heading : undefined, pitch: 58 } : null;
  const frame = [...day.segments.flatMap((segment) => [segment.from, segment.to]), ...status.positions];

  const chooseMe = (key: string) => {
    setMe(key);
    localStorage.setItem(`raahgir.live.me.${scope}`, key);
  };
  const leaveBy = next && eta && !next.here ? minutesOf(next.stop.start) - eta.minutes : null;

  return (
    <section className="c-live" aria-label="Live trip day">
      <MapFrame label="Live map of the family" className="c-mapframe--live">
        {() => (
          <>
            <MapView mode={camera ? '3d' : 'flat'} lines={lines} markers={markers} frame={frame} follow={camera} label="Live map of the family" padding={{ top: 70, right: 60, bottom: 60, left: 60 }} />
            <div className="c-mapframe__label">
              <div className="c-mapframe__title">{status.live ? 'Live' : 'Live sharing is off'}</div>
              <div className="c-mapframe__sub">
                {status.positions.length > 0 ? `${status.positions.length} ${status.positions.length === 1 ? 'phone' : 'phones'} sharing` : 'No one is sharing yet'}
                {next ? `. The bold line is the way to ${next.stop.name}.` : ''}
              </div>
            </div>
          </>
        )}
      </MapFrame>

      <aside className="c-livecard">
        {!isToday ? <p className="c-notice">This day is {longDate(day.date)}. Live mode is for the day itself; you can try it now, and drive times will be typical.</p> : null}

        {next ? (
          <div className="c-next">
            <p className="c-aside">{next.here ? 'Now' : 'Next'}</p>
            <button type="button" className="c-next__place" onClick={() => onOpen(next.stop.id)}>
              <Framed photo={photos.get(next.stop.id)} alt={next.stop.name} ratio="3 / 2" />
              <span className="c-next__name">{next.stop.name}</span>
            </button>
            <p className="c-next__when">
              {next.here ? `Until ${next.stop.end}` : `Planned for ${next.stop.start}`}
              {next.stop.split ? `. ${next.stop.split.names.join(' and ')}: ${next.stop.split.activity.toLowerCase()}` : ''}
            </p>
            {eta ? (
              <p className="c-next__eta">
                {duration(eta.minutes)} from {fix ? 'you' : (status.positions[0]?.name ?? 'here')}
                {eta.delayMinutes > 2 ? `, ${eta.delayMinutes} min of it traffic` : ''} <Basis kind={eta.basis} />
                {leaveBy !== null ? <span className="c-next__leave">{leaveBy > now || !isToday ? `Leave by ${clockOf(leaveBy)}` : 'Leave now to keep to the plan'}</span> : null}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="c-aside">The day’s plan is done. Rest well.</p>
        )}

        {weather?.[0] ? (
          <p className="c-livecard__weather">
            {weatherLine(weather[0])} <Basis kind={weather[0].basis} />
          </p>
        ) : null}

        <div className="c-livecard__share">
          {status.live ? (
            <>
              <label>
                <span className="c-aside">I am</span>
                <select value={me} onChange={(event) => chooseMe(event.target.value)}>
                  <option value="">Choose your name</option>
                  {travellers.map((traveller) => (
                    <option key={traveller.key} value={traveller.key}>
                      {traveller.name}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="c-button" disabled={!me} onClick={() => setSharing(!sharing)}>
                {sharing ? 'Stop sharing my location' : 'Share my location'}
              </button>
              {fix ? (
                <label className="c-check">
                  <input type="checkbox" checked={follow} onChange={(event) => setFollow(event.target.checked)} />
                  Follow me on the map
                </label>
              ) : null}
            </>
          ) : canStart && tripId ? (
            <button type="button" className="c-button" onClick={() => void api.liveStart(tripId).then(setStatus).catch((failure: Error) => setError(failure.message))}>
              Turn on live sharing for today
            </button>
          ) : (
            <p className="c-aside">The trip’s owner turns on live sharing on the day. This page will show everyone once they do.</p>
          )}
          {status.live && canStart && tripId ? (
            <button type="button" className="c-link" onClick={() => void api.liveStop(tripId).then(setStatus).catch((failure: Error) => setError(failure.message))}>
              Turn off live sharing for everyone
            </button>
          ) : null}
          <p className="c-livecard__privacy">Positions are seen only by this trip, never stored, and forgotten when sharing ends or at midnight.</p>
          {error ? <p className="c-error">{error}</p> : null}
        </div>

        {status.positions.length > 0 ? (
          <ul className="c-livecard__people">
            {status.positions.map((position) => (
              <li key={position.memberKey}>
                <span className="c-dot" style={{ background: colourOf(position.memberKey) }} />
                {position.name}
                <span className="c-aside">
                  {Date.now() - Date.parse(position.at) < 60_000 ? 'just now' : `${Math.round((Date.now() - Date.parse(position.at)) / 60_000)} min ago`}
                  {next ? `, ${km(position, next.stop) < 0.15 ? 'at' : `${km(position, next.stop).toFixed(1)} km from`} ${next.stop.name}` : ''}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </aside>
    </section>
  );
}
