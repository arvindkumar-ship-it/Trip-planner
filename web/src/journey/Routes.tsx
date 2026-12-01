import { useEffect, useMemo, useState } from 'react';
import type { DraftTrip } from '../draft';
import { ApiError, api, waitForJob, type CitySummary, type ItineraryOption, type Pace } from '../api';
import { PENDING_TRY_KEY } from '../pages/auth/AuthPages';
import { Link, navigate, useDocumentTitle } from '../router';
import { useSession } from '../session';
import { MapView, type MapLine, type MapMarker } from '../components/MapView';
import { Basis, JourneyHeader, Ornament, PhotoCredits } from './Chrome';
import { clearComposed, isComposed, readDraft, rememberPendingPace } from './flow';
import { daysFor } from './Start';
import { useDayLimits } from './limits';
import { useWake } from '../lib/wake';
import { dateRange, duration, nameList, rupeesShort, useCities, usePhotos } from './lib';
import { useRoads } from './roads';

const FATIGUE_TEXT: Record<string, string> = { low: 'Gentle', medium: 'Steady', high: 'Full days' };
const NIGHTS = ['no nights', 'one night', 'two nights', 'three nights', 'four nights', 'five nights'];

/** The three ways to do the trip, side by side, each on its own real map. */
export function RouteChoice({
  options,
  cities,
  choosing,
  onChoose,
  chooseLabel = (label) => `Choose ${label}`,
  saveNote,
}: {
  options: ItineraryOption[];
  cities: CitySummary[];
  choosing: Pace | null;
  onChoose: (pace: Pace) => void;
  /** What the button says: "Choose Balanced", or "Save Balanced" for a visitor who has to sign up. */
  chooseLabel?: (label: string) => string;
  /** A line under every button, said before the click (an account or a plan is needed). */
  saveNote?: string | null;
}) {
  const topStops = useMemo(() => {
    // One photo per city on each map: the most famous place that option visits there.
    const places = new Map(cities.flatMap((city) => city.places.map((place) => [place.id, place])));
    return options.map((option) => {
      // One city: show the places this option visits, so the three maps differ the way the options do.
      if (option.route.length === 1) {
        const seen = new Map<string, { id: string; popularity: number; lat: number; lng: number; name: string }>();
        for (const day of option.map.days) {
          for (const stop of day.stops) {
            const place = places.get(stop.id);
            if (place && !seen.has(place.id) && place.category !== 'food') seen.set(place.id, { id: place.id, popularity: place.popularity, lat: place.lat, lng: place.lng, name: place.name });
          }
        }
        return [...seen.values()].slice(0, 12);
      }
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
          <RouteCard
            key={option.pace}
            option={option}
            cities={cities}
            stops={topStops[index] ?? []}
            photos={photos}
            choosing={choosing}
            onChoose={onChoose}
            featured={option.pace === 'balanced'}
            chooseLabel={chooseLabel(option.label)}
            saveNote={saveNote ?? null}
            fewest={Math.min(...options.map((entry) => entry.visits ?? 0))}
          />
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
  chooseLabel,
  saveNote,
  fewest,
}: {
  chooseLabel: string;
  saveNote: string | null;
  fewest: number;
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
    ...stops.map((stop, index) => ({ id: `photo-${stop.id}`, kind: 'photo' as const, lat: stop.lat, lng: stop.lng, title: stop.name, photoUrl: photos.get(stop.id)?.url ?? null, size: 34, label: String(index + 1), badge: bases.length === 1 ? String(index + 1) : undefined })),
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
        <dl className="c-route__key" aria-label="How this route differs">
          <div>
            <dt>Places a day</dt>
            <dd>{option.activitiesPerDay}</dd>
          </div>
          <div>
            <dt>Days run</dt>
            <dd className="c-route__hours">{option.hours ? `${option.hours.start}–${option.hours.end}` : 'Your hours'}</dd>
          </div>
          <div>
            <dt>Rest breaks</dt>
            <dd>{option.restBreaks ?? 0}</dd>
          </div>
        </dl>
        {option.visits !== undefined && option.visits > fewest ? <p className="c-route__more">{option.visits - fewest} more places than the gentlest route</p> : null}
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
          {choosing === option.pace ? 'Saving…' : chooseLabel}
        </button>
        {saveNote ? <p className="c-route__note">{saveNote}</p> : null}
      </div>
    </article>
  );
}

/**
 * "Composing…": planning each day hour by hour takes seconds, and the free server may first have
 * to wake up. The wait counts up, says what is happening, and can be left.
 */
export function Composing({ text = 'Composing three routes', onCancel }: { text?: string; onCancel?: () => void }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const { state: server } = useWake();
  // Only say the server is waking when it really is; otherwise say plainly that long trips take longer.
  const stage =
    server === 'waking'
      ? 'Waking our server after a quiet spell first'
      : seconds < 5
        ? 'Reading opening hours, crowds and the roads between'
        : seconds < 15
          ? 'Planning each day hour by hour for every person'
          : seconds < 35
            ? 'Comparing rests, splits and the order of stops'
            : 'Longer trips take a while on our small server. It is still working; keep this page open';
  return (
    <div className="c-composing" role="status" aria-live="polite">
      <Ornament width={60} />
      <p className="c-composing__title">{text}</p>
      <div className="c-composing__bar" aria-hidden="true">
        <span style={{ width: `${Math.min(95, 95 * (1 - Math.exp(-seconds / 30)))}%` }} />
      </div>
      <p className="c-aside">
        {stage}. {seconds > 2 ? `${seconds} s` : ''}
      </p>
      {onCancel ? (
        <button type="button" className="c-link" onClick={onCancel}>
          Go back
        </button>
      ) : null}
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
        const answer = await waitForJob(() => api.tryOptionsStart(draft), api.tryOptionsJob);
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
        const tripId = id;
        const answer = await waitForJob(() => api.itineraryOptionsStart(tripId), (jobId) => api.itineraryOptionsJob(tripId, jobId));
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
  // Only a trip composed in this tab is planned; a pasted link goes back to the start instead.
  const composed = useMemo(() => isComposed(draft), [draft]);
  useEffect(() => {
    if (!composed) navigate('/', { replace: true });
  }, [composed]);
  const limits = useDayLimits();
  const [options, setOptions] = useState<ItineraryOption[] | null>(null);
  const [optionsId, setOptionsId] = useState<string | null>(null);
  const [tripId, setTripId] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [choosing, setChoosing] = useState<Pace | null>(null);

  useEffect(() => {
    // Wait until we know whether the visitor is signed in: that decides between a preview and a saved trip.
    if (state.status === 'loading' || !composed) return;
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
  }, [state.status, signedIn, draft, composed]);

  const choose = async (pace: Pace) => {
    if (!session) {
      localStorage.setItem(PENDING_TRY_KEY, '1');
      rememberPendingPace(pace);
      navigate('/signup?from=compose');
      return;
    }
    if (!tripId || !optionsId) return;
    setChoosing(pace);
    try {
      await api.startItinerary(tripId, optionsId, pace);
      sessionStorage.removeItem(COMPOSE_TRIP_KEY);
      composing.clear();
      clearComposed();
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
        <p className="c-steps">
          <Link to="/">Your trip</Link>
          <span aria-hidden="true">/</span>
          <Link to="/plan/places">Places</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="step">Routes</span>
        </p>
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
      {!error && (!options || !cities) ? <Composing onCancel={() => navigate('/plan/places')} /> : null}
      {options && cities ? (
        <RouteChoice
          options={options}
          cities={cities}
          choosing={choosing}
          onChoose={(pace) => void choose(pace)}
          chooseLabel={(label) => (session ? `Choose ${label}` : `Save ${label}`)}
          saveNote={
            session
              ? null
              : limits.saveDays !== null && draft.days > limits.saveDays
                ? `Saving needs a free account, and a ${draft.days}-day trip needs a paid plan (the free plan saves up to ${limits.saveDays} days).`
                : 'Saving needs a free account. It takes a minute, and this route is kept for you.'
          }
        />
      ) : null}
    </div>
  );
}
