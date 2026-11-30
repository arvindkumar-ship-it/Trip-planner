import { useEffect, useState, type ReactNode } from 'react';
import { ApiError, api, waitForJob, type ItineraryDetail, type ItineraryOption, type Pace, type SharedItinerary } from '../api';
import type { DraftTrip } from '../draft';
import { Link, navigate, useDocumentTitle, useLocation } from '../router';
import { Journey } from './Journey';
import { JourneyHeader, Ornament } from './Chrome';
import { useCities } from './lib';
import { Composing, RouteChoice } from './Routes';

/**
 * A saved trip's journey: the three routes until one is chosen, then the plan, the 3D visit and
 * the live day. A pace chosen before signing up (?compose=balanced) is applied straight away.
 */
export function JourneyTab({
  tripId,
  draft,
  canEdit,
  onOpenTab,
  shareCount,
  hasSinglePlan,
}: {
  tripId: string;
  draft: DraftTrip;
  canEdit: boolean;
  /** Opens one of the trip's other sections: 'route' (edit days and versions), 'share', 'feedback', 'plan'. */
  onOpenTab: (tab: string) => void;
  shareCount: number;
  hasSinglePlan: boolean;
}) {
  const { search } = useLocation();
  const { cities, error: citiesError } = useCities();
  const [detail, setDetail] = useState<ItineraryDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<{ optionsId: string; options: ItineraryOption[] } | null>(null);
  const [choosing, setChoosing] = useState<Pace | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let live = true;
    setError(null);
    api.itinerary(tripId).then(
      (answer) => {
        if (!live) return;
        setDetail(answer);
        setMissing(false);
      },
      (failure: unknown) => {
        if (!live) return;
        if (failure instanceof ApiError && failure.status === 404) setMissing(true);
        else setError((failure as Error).message);
      },
    );
    return () => {
      live = false;
    };
  }, [tripId, version]);

  const choose = async (optionsId: string, pace: Pace) => {
    setChoosing(pace);
    try {
      await api.startItinerary(tripId, optionsId, pace);
      navigate(`/app/trips/${tripId}`, { replace: true });
      setOptions(null);
      setVersion((value) => value + 1);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setChoosing(null);
    }
  };

  // No itinerary yet: plan the three options (and choose the one picked before signup, if any).
  useEffect(() => {
    if (!missing || !canEdit || options) return;
    let live = true;
    waitForJob(() => api.itineraryOptionsStart(tripId), (jobId) => api.itineraryOptionsJob(tripId, jobId)).then(
      (answer) => {
        if (!live) return;
        setOptions(answer);
        // Only a pace carried in this page's address (straight after signup) is applied; nothing stored is.
        const pending = search.get('compose') as Pace | null;
        if (pending && answer.options.some((option) => option.pace === pending)) void choose(answer.optionsId, pending);
      },
      (failure: Error) => live && setError(failure.message),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing, canEdit, tripId]);

  if (error || citiesError) {
    return (
      <div className="c-error">
        <p>{error ?? citiesError?.message}</p>
        <button type="button" className="c-link" onClick={() => setVersion((value) => value + 1)}>
          Try again
        </button>
      </div>
    );
  }
  if (!cities || (!detail && !missing)) return <Composing text="Opening the journey" />;

  if (missing) {
    if (!canEdit) return <p className="c-aside">This trip has no journey yet. Someone who can plan trips in this workspace can choose its route.</p>;
    if (!options || choosing) return <Composing text={choosing ? 'Saving your route' : 'Composing three routes'} />;
    return (
      <div className="c-journey">
        <section className="c-places__intro">
          <h1>Three ways to make the journey</h1>
          <p className="c-aside">Choose one. You can still change any day after.</p>
        </section>
        <RouteChoice options={options.options} cities={cities} choosing={choosing} onChoose={(pace) => void choose(options.optionsId, pace)} />
      </div>
    );
  }

  const current = detail!.current as ItineraryDetail['current'] & { plan?: unknown };
  return (
    <Journey
      data={{
        title: '',
        map: detail!.map,
        route: current.route,
        travellers: detail!.travellers ?? draft.members.map((member) => ({ key: member.key, name: member.name, ageBand: member.ageBand })),
        members: draft.members,
        origin: detail!.origin ?? draft.origin ?? null,
        budget: detail!.budget ?? draft.budget ?? 'comfortable',
        plan: current.plan,
        notice: detail!.notice,
      }}
      cities={cities}
      tripId={tripId}
      canEdit={canEdit}
      onChanged={() => setVersion((value) => value + 1)}
      nav={<TripMenu versions={detail!.versions.length} shareCount={shareCount} hasSinglePlan={hasSinglePlan} onOpenTab={onOpenTab} />}
    />
  );
}

/** Share first (it is what a family does most), everything rarer in one "More" menu. */
function TripMenu({ versions, shareCount, hasSinglePlan, onOpenTab }: { versions: number; shareCount: number; hasSinglePlan: boolean; onOpenTab: (tab: string) => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => !(event.target as HTMLElement).closest('.c-menu') && setOpen(false);
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const item = (tab: string, label: string) => (
    <button
      type="button"
      role="menuitem"
      onClick={() => {
        setOpen(false);
        onOpenTab(tab);
      }}
    >
      {label}
    </button>
  );
  return (
    <span className="c-tripmenu">
      <span className="c-menu">
        <button type="button" className="c-menu__button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          More
        </button>
        {open ? (
          <span className="c-menu__list" role="menu">
            {item('route', `Reorder days and earlier versions (${versions})`)}
            {item('feedback', 'After the trip: rate the places')}
            {hasSinglePlan ? item('plan', 'The older single-city plan') : null}
          </span>
        ) : null}
      </span>
      <button type="button" className="c-button c-button--small" onClick={() => onOpenTab('share')}>
        Share{shareCount ? ` (${shareCount})` : ''}
      </button>
    </span>
  );
}

/** The page a family opens from WhatsApp: the journey to read, and the live day on their phones. */
export function SharedJourney({ token, fallback }: { token: string; fallback: ReactNode }) {
  const [data, setData] = useState<SharedItinerary | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'none' | 'failed'>('loading');
  const [error, setError] = useState('');
  const { cities } = useCities();
  useDocumentTitle(data?.title ?? 'Shared journey');

  useEffect(() => {
    api.sharedItinerary(token).then(
      (answer) => {
        setData(answer);
        setState('ready');
      },
      (failure: unknown) => {
        // A link to a single-city plan (no journey) opens the older page.
        if (failure instanceof ApiError && failure.status === 404 && /no itinerary/i.test(failure.message)) setState('none');
        else {
          setError((failure as Error).message);
          setState('failed');
        }
      },
    );
  }, [token]);

  if (state === 'none') return <>{fallback}</>;
  return (
    <div className="c-page c-shared">
      <JourneyHeader
        right={
          data?.brand ? (
            <span className="c-brand">
              {data.brand.name}
              {data.brand.phone ? (
                <>
                  {' '}
                  <a href={`tel:${data.brand.phone.replace(/\s/g, '')}`}>{data.brand.phone}</a>
                </>
              ) : null}
            </span>
          ) : (
            <Link to="/">Plan your own</Link>
          )
        }
      />
      {state === 'loading' || !cities ? <Composing text="Opening the journey" /> : null}
      {state === 'failed' ? (
        <section className="c-places__intro">
          <Ornament />
          <h1>This journey is not available</h1>
          <p className="c-aside">{error}</p>
        </section>
      ) : null}
      {state === 'ready' && data && cities ? (
        <Journey
          data={{
            title: data.title,
            map: data.map,
            route: data.route,
            travellers: data.travellers,
            members: [],
            origin: null,
            plan: (data as SharedItinerary & { plan?: unknown }).plan,
            notice: data.notice,
          }}
          cities={cities}
          shareToken={token}
          canEdit={false}
        />
      ) : null}
    </div>
  );
}
