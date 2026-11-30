import { useEffect, useMemo, useState } from 'react';
import type { DraftTrip } from '../draft';
import { ApiError, api, type CitySummary, type ItineraryOption, type Pace } from '../api';
import { PENDING_TRY_KEY } from '../pages/auth/AuthPages';
import { Link, navigate, useDocumentTitle } from '../router';
import { useSession } from '../session';
import { MapView, type MapLine, type MapMarker } from '../components/MapView';
import { Basis, JourneyHeader, Ornament, PhotoCredits } from './Chrome';
import { PENDING_PACE_KEY, readDraft } from './flow';
import { daysFor } from './Start';
import { dateRange, duration, nameList, rupeesShort, useCities, usePhotos } from './lib';
import { useRoads } from './roads';

const FATIGUE_TEXT: Record<string, string> = { low: 'Gentle', medium: 'Steady', high: 'Full days' };
const NIGHTS = ['no nights', 'one night', 'two nights', 'three nights', 'four nights', 'five nights'];

/** The three ways to do the trip, side by side, each on its own real map. */
export function RouteChoice({ options, cities, choosing, onChoose }: { options: ItineraryOption[]; cities: CitySummary[]; choosing: Pace | null; onChoose: (pace: Pace) => void }) {
  const topStops = useMemo(() => {
    // One photo per city on each map: the most famous place that option visits there.
    const places = new Map(cities.flatMap((city) => city.places.map((place) => [place.id, place])));
    return options.map((option) => {
      const best = new Map<string, { id: string; popularity: number; lat: number; lng: number; name: string }>();
      for (const day of option.map.days) {
        for (const stop of day.stops) {
          const place = places.get(stop.id);
          if (!place) continue;
          const current = best.get(day.cityId);
          if (!current || place.popularity > current.popularity) best.set(day.cityId, { id: place.id, popularity: place.popularity, lat: place.lat, lng: place.lng, name: place.name });
        }
      }
      return [...best.values()];
    });
  }, [options, cities]);
  const photos = usePhotos([...new Set(topStops.flat().map((stop) => stop.id))], 640);

  return (
    <>
      <div className="c-routes">
        {options.map((option, index) => (
          <RouteCard key={option.pace} option={option} cities={cities} stops={topStops[index] ?? []} photos={photos} choosing={choosing} onChoose={onChoose} featured={option.pace === 'balanced'} />
        ))}
      </div>
      <footer className="c-footnote">
        <p className="c-aside">Drive times and costs are estimates from the road network and typical prices, not live. Traffic and weather turn live on the day of travel where a live source is set up.</p>
        <PhotoCredits photos={[...photos.values()]} />
      </footer>
    </>
  );
}

function RouteCard({
  option,
  cities,
  stops,
  photos,
  choosing,
  onChoose,
  featured,
}: {
  option: ItineraryOption;
  cities: CitySummary[];
  stops: Array<{ id: string; lat: number; lng: number; name: string }>;
  photos: ReturnType<typeof usePhotos>;
  choosing: Pace | null;
  onChoose: (pace: Pace) => void;
  featured: boolean;
}) {
  const bases = option.route.map((base) => cities.find((city) => city.id === base.cityId)).filter((city): city is CitySummary => Boolean(city));
  const legs = bases.slice(1).map((city, index) => [bases[index]!.defaultBase, city.defaultBase]);
  const roads = useRoads(legs);
  const lines: MapLine[] = roads.map((road, index) => ({ id: `leg-${index}`, coordinates: road.coordinates, style: 'route' }));
  const markers: MapMarker[] = [
    ...bases.map((city, index) => ({ id: `stay-${city.id}`, kind: 'label' as const, lat: city.defaultBase.lat, lng: city.defaultBase.lng, title: city.name, label: `${['I', 'II', 'III', 'IV', 'V', 'VI'][index]}  ${city.name}` })),
    ...stops.map((stop) => ({ id: `photo-${stop.id}`, kind: 'photo' as const, lat: stop.lat, lng: stop.lng, title: stop.name, photoUrl: photos.get(stop.id)?.url ?? null, size: 34 })),
  ];
  const frame = bases.length > 1 ? bases.map((city) => city.defaultBase) : stops.length > 0 ? [bases[0]!.defaultBase, ...stops] : bases.map((city) => city.defaultBase);
  const byRoad = roads.every((road) => road.basis === 'road');
  const km = roads.reduce((sum, road) => sum + road.km, 0);
  const blocked = option.issues.some((issue) => issue.severity === 'block');

  return (
    <article className={`c-route${featured ? ' c-route--featured' : ''}`} aria-labelledby={`route-${option.pace}`}>
      <div className="c-route__map">
        <MapView lines={lines} markers={markers} frame={frame} label={`Map of the ${option.label} route`} padding={{ top: 40, right: 50, bottom: 40, left: 40 }} />
      </div>
      <div className="c-route__body">
        <h2 id={`route-${option.pace}`}>{option.label}</h2>
        <p className="c-aside">{option.bestFor}</p>
        <ol className="c-route__cities">
          {option.route.map((base) => (
            <li key={base.cityId}>
              <span>{base.cityName}</span>
              <span className="c-route__nights">{NIGHTS[base.nights] ?? `${base.nights} nights`}</span>
            </li>
          ))}
        </ol>
        <dl className="c-route__facts">
          <div>
            <dt>Between cities</dt>
            <dd>
              {option.intercityMinutes === 0 ? 'No long drives' : `${duration(option.intercityMinutes)}${km > 0 ? `, ${Math.round(km)} km` : ''}`} <Basis kind={option.intercityMinutes === 0 ? 'estimated' : byRoad ? 'road' : 'estimated'} />
            </dd>
          </div>
          <div>
            <dt>Each day</dt>
            <dd>About {option.activitiesPerDay} places</dd>
          </div>
          <div>
            <dt>Pace</dt>
            <dd>{FATIGUE_TEXT[String(option.fatigue.level).toLowerCase()] ?? option.fatigue.level}</dd>
          </div>
          <div>
            <dt>Budget</dt>
            <dd>
              {rupeesShort(option.budget.lowInr)} to {rupeesShort(option.budget.highInr)} <Basis kind="estimated" />
            </dd>
          </div>
        </dl>
        <ul className="c-route__tradeoffs">
          {option.tradeOffs.map((line) => (
            <li key={line}>{line}</li>
          ))}
          {option.issues.map((issue) => (
            <li key={issue.message} className="c-route__issue">
              {issue.message}
            </li>
          ))}
        </ul>
        <p className="c-route__excludes">{option.budget.excludes}</p>
        <button type="button" className={featured ? 'c-button' : 'c-button c-button--quiet'} disabled={blocked || choosing !== null} onClick={() => onChoose(option.pace)}>
          {choosing === option.pace ? 'Saving…' : `Choose ${option.label}`}
        </button>
      </div>
    </article>
  );
}

/** "Composing…": planning each day hour by hour takes a few seconds. */
export function Composing({ text = 'Composing three routes' }: { text?: string }) {
  return (
    <div className="c-composing" role="status">
      <Ornament width={60} />
      <p className="c-composing__title">{text}</p>
      <p className="c-aside">Each day is planned hour by hour for every person: openings, rests, splits and the drive between.</p>
    </div>
  );
}

/** Says plainly which chosen cities no route could fit, and how many days would fit them all. */
function DroppedCities({ draft, options, cities }: { draft: DraftTrip; options: ItineraryOption[]; cities: CitySummary[] }) {
  const routed = new Set(options.flatMap((option) => option.route.map((base) => base.cityId)));
  const missing = (draft.cityIds ?? []).filter((id) => !routed.has(id));
  if (missing.length === 0) return null;
  const names = missing.map((id) => cities.find((city) => city.id === id)?.name ?? id);
  const needed = daysFor(draft.cityIds!.length);
  return (
    <div className="c-notice c-notice--wide">
      {nameList(names)} did not fit in {draft.days} {draft.days === 1 ? 'day' : 'days'}: each city needs at least two nights, so {draft.cityIds!.length} cities need {needed} days.{' '}
      <Link to="/" className="c-link">
        Change the dates
      </Link>
    </div>
  );
}

const COMPOSE_TRIP_KEY = 'raahgir.compose.trip';

type Composed = { tripId: string | null; optionsId: string | null; options: ItineraryOption[]; existingTripId?: string };
const composing = new Map<string, Promise<Composed>>();

/**
 * Plans the three routes once per draft, however many times the page mounts: planning takes
 * seconds, an anonymous preview is rate-limited, and a signed-in visitor must get one trip, not two.
 */
function composeOnce(draft: DraftTrip, signedIn: boolean): Promise<Composed> {
  const fingerprint = `${signedIn ? 'user' : 'anon'}:${JSON.stringify(draft)}`;
  let job = composing.get(fingerprint);
  if (!job) {
    job = (async (): Promise<Composed> => {
      if (!signedIn) {
        const answer = await api.tryOptions(draft);
        return { tripId: null, optionsId: null, options: answer.options };
      }
      // One trip per composed draft, even if the page is reloaded.
      const saved = sessionStorage.getItem(COMPOSE_TRIP_KEY);
      let id = saved && JSON.parse(saved).fingerprint === fingerprint ? (JSON.parse(saved).tripId as string) : null;
      if (!id) {
        id = (await api.createTrip({ draft })).id;
        sessionStorage.setItem(COMPOSE_TRIP_KEY, JSON.stringify({ fingerprint, tripId: id }));
      }
      try {
        const answer = await api.itineraryOptions(id);
        return { tripId: id, optionsId: answer.optionsId, options: answer.options };
      } catch (failure) {
        if (failure instanceof ApiError && failure.status === 409) return { tripId: id, optionsId: null, options: [], existingTripId: id };
        throw failure;
      }
    })();
    composing.set(fingerprint, job);
    job.catch(() => composing.delete(fingerprint));
  }
  return job;
}

/** Step three. Anyone can see the three routes; choosing one saves the trip, which needs an account. */
export function RoutesPage() {
  useDocumentTitle('Three routes');
  const { session, state } = useSession();
  const signedIn = state.status === 'signed-in';
  const { cities, error: citiesError } = useCities();
  const draft = useMemo(readDraft, []);
  const [options, setOptions] = useState<ItineraryOption[] | null>(null);
  const [optionsId, setOptionsId] = useState<string | null>(null);
  const [tripId, setTripId] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [choosing, setChoosing] = useState<Pace | null>(null);

  useEffect(() => {
    // Wait until we know whether the visitor is signed in: that decides between a preview and a saved trip.
    if (state.status === 'loading') return;
    let live = true;
    const fail = (failure: unknown) => live && setError({ message: (failure as Error).message, code: failure instanceof ApiError ? failure.code : undefined });
    composeOnce(draft, signedIn).then((answer) => {
      if (!live) return;
      if (answer.existingTripId) {
        navigate(`/app/trips/${answer.existingTripId}`, { replace: true });
        return;
      }
      setTripId(answer.tripId);
      setOptions(answer.options);
      setOptionsId(answer.optionsId);
    }, fail);
    return () => {
      live = false;
    };
  }, [state.status, signedIn, draft]);

  const choose = async (pace: Pace) => {
    if (!session) {
      localStorage.setItem(PENDING_TRY_KEY, '1');
      localStorage.setItem(PENDING_PACE_KEY, pace);
      navigate('/signup?from=compose');
      return;
    }
    if (!tripId || !optionsId) return;
    setChoosing(pace);
    try {
      await api.startItinerary(tripId, optionsId, pace);
      sessionStorage.removeItem(COMPOSE_TRIP_KEY);
      composing.clear();
      navigate(`/app/trips/${tripId}`);
    } catch (failure) {
      setError({ message: (failure as Error).message, code: failure instanceof ApiError ? failure.code : undefined });
      setChoosing(null);
    }
  };

  return (
    <div className="c-page c-routes-page">
      <JourneyHeader />
      <section className="c-places__intro">
        <p className="c-aside">Step three of three</p>
        <h1>Three ways to make the journey</h1>
        <p className="c-aside">
          For {nameList(draft.members.map((member) => member.name))}, {dateRange(draft.startDate, draft.days)}. Every route keeps your must-sees and plans each day for each person.
        </p>
      </section>
      {error ? (
        <div className="c-error">
          <p>{error.message}</p>
          {error.code === 'signup_required' ? (
            <p>
              <Link
                to="/signup?from=compose"
                className="c-button"
                onClick={() => {
                  localStorage.setItem(PENDING_TRY_KEY, '1');
                }}
              >
                Create a free account
              </Link>
            </p>
          ) : error.code === 'upgrade_required' || error.code === 'quota_exceeded' ? (
            <p>
              <Link to="/app/settings/billing" className="c-button">
                See plans
              </Link>
            </p>
          ) : (
            <p>
              <Link to="/plan/places" className="c-link">
                Back to places
              </Link>
            </p>
          )}
        </div>
      ) : null}
      {citiesError ? <p className="c-error">{citiesError.message}</p> : null}
      {options && cities && draft.cityIds?.length ? <DroppedCities draft={draft} options={options} cities={cities} /> : null}
      {!error && (!options || !cities) ? <Composing /> : null}
      {options && cities ? <RouteChoice options={options} cities={cities} choosing={choosing} onChoose={(pace) => void choose(pace)} /> : null}
    </div>
  );
}
