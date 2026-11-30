import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { ApiError, api, type CitySummary, type SavedTraveller, type TripCard, type TripDetail } from '../../api';
import { initialDraft, newMember, type DraftTrip } from '../../draft';
import { Link, navigate, useDocumentTitle, useLocation } from '../../router';
import { hasRole, useSession, useSignedIn } from '../../session';
import { Badge, CopyField, EmptyState, ErrorOrUpgrade, Loading, LoadError, Modal, formatWhen, timeAgo, useAction, useLoad } from '../../components/kit';
import { Button, Field, MemberChip, Notice, Segmented } from '../../components/ui';
import { CATEGORY_LABELS, formatDate } from '../../labels';
import { Planner } from '../Planner';
import { ItineraryTab } from './ItineraryTab';
const JourneyTab = lazy(() => import('../../journey/JourneyTab').then((module) => ({ default: module.JourneyTab })));
import { PlanView } from '../PlanView';
import { TripTile } from './Dashboard';

/* ==========================================================================================
 * All trips
 * ======================================================================================== */

export function TripsList() {
  const session = useSignedIn();
  const agency = session.workspace.kind === 'agency';
  useDocumentTitle(agency ? 'Client trips' : 'Trips');
  const [query, setQuery] = useState('');
  const [archived, setArchived] = useState(false);
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query), 250);
    return () => window.clearTimeout(timer);
  }, [query]);
  const trips = useLoad<TripCard[]>(() => api.trips(archived, debounced), [archived, debounced, session.workspace.id]);

  return (
    <div className="page">
      <header className="app-heading">
        <div>
          <h1>{agency ? 'Client trips' : 'Your trips'}</h1>
          <p className="muted">Every trip keeps its plan history. Open one to replan, share or give feedback.</p>
        </div>
        {hasRole(session, 'planner') ? (
          <Link to="/app/trips/new" className="button button--primary">
            Plan a new trip
          </Link>
        ) : null}
      </header>
      <div className="toolbar">
        <input className="input toolbar__search" type="search" placeholder={agency ? 'Search by trip or client' : 'Search trips'} aria-label="Search trips" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Segmented
          label="Show"
          value={archived ? 'archived' : 'active'}
          options={[
            { value: 'active', label: 'Active' },
            { value: 'archived', label: 'Archived' },
          ]}
          onChange={(value) => setArchived(value === 'archived')}
        />
      </div>
      {trips.state.status === 'loading' ? (
        <Loading />
      ) : trips.state.status === 'failed' ? (
        <LoadError error={trips.state.error} onRetry={() => void trips.reload()} />
      ) : trips.state.data.length === 0 ? (
        <EmptyState title={query ? 'No trips match' : archived ? 'Nothing archived' : 'No trips yet'}>{query ? 'Try another name.' : 'Plans you make appear here.'}</EmptyState>
      ) : (
        <div className="trip-grid">
          {trips.state.data.map((trip) => (
            <TripTile key={trip.id} trip={trip} />
          ))}
        </div>
      )}
    </div>
  );
}

/* ==========================================================================================
 * New trip: the wizard, seeded with saved family profiles
 * ======================================================================================== */

const FLASH_KEY = 'raahgir.flash';

function seedDraft(family: SavedTraveller[], vegetarian: boolean): DraftTrip {
  const draft = initialDraft();
  if (family.length > 0) {
    draft.members = family.slice(0, 8).map((saved) => ({ ...saved.member, key: `${saved.id}:${Date.now().toString(36)}` }));
  } else {
    draft.members = draft.members.map((member) => ({ ...member, vegetarian }));
  }
  return draft;
}

export function NewTrip() {
  useDocumentTitle('Plan a trip');
  const session = useSignedIn();
  const family = useLoad<SavedTraveller[]>(api.travellers, [session.workspace.id]);
  const [draft, setDraft] = useState<DraftTrip | null>(null);
  const [title, setTitle] = useState('');
  const [clientName, setClientName] = useState('');
  const { busy, error, run } = useAction();
  const agency = session.workspace.kind === 'agency';

  useEffect(() => {
    if (family.state.status === 'ready' && !draft) setDraft(seedDraft(session.workspace.kind === 'agency' ? [] : family.state.data, session.user.defaultVegetarian));
    if (family.state.status === 'failed' && !draft) setDraft(seedDraft([], session.user.defaultVegetarian));
  }, [family.state, draft, session]);

  if (!hasRole(session, 'planner')) return <Notice tone="warning">Viewers can read trips but not create them. Ask an admin to change your role.</Notice>;
  if (!draft || busy) return <Loading label={busy ? (draft?.depth === 'deep' ? 'Deep planning: about half a minute…' : 'Saving and planning…') : 'Loading…'} />;

  const plan = () =>
    void run(async () => {
      const trip = await api.createTrip({ title: title || undefined, clientName: clientName || null, draft });
      try {
        await api.planTrip(trip.id, draft.depth);
      } catch (planError) {
        sessionStorage.setItem(FLASH_KEY, JSON.stringify({ message: (planError as Error).message, code: planError instanceof ApiError ? planError.code : undefined }));
      }
      navigate(`/app/trips/${trip.id}`);
    });

  return (
    <div className="page">
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Planner
        draft={draft}
        onChange={setDraft}
        onPlan={plan}
        family={family.state.status === 'ready' ? family.state.data : []}
        header={
          <div className="trip-meta rg-band">
            <Field label="Trip name" hint="Optional. We name it after the city and month.">
              {(id) => <input id={id} className="input" maxLength={100} placeholder="Jaipur with Dadi, December" value={title} onChange={(e) => setTitle(e.target.value)} />}
            </Field>
            {agency ? (
              <Field label="Client">
                {(id) => <input id={id} className="input" maxLength={80} placeholder="Sharma family" value={clientName} onChange={(e) => setClientName(e.target.value)} />}
              </Field>
            ) : null}
          </div>
        }
      />
    </div>
  );
}

/* ==========================================================================================
 * A saved trip: plan, history, sharing, feedback
 * ======================================================================================== */

type Tab = 'journey' | 'plan' | 'route' | 'history' | 'share' | 'feedback';

export function TripPage({ id }: { id: string }) {
  const session = useSignedIn();
  const { refresh } = useSession();
  const { search } = useLocation();
  const [version, setVersion] = useState<number | undefined>(undefined);
  const detail = useLoad<TripDetail>(() => api.trip(id, version), [id, version, session.workspace.id]);
  const cities = useLoad<CitySummary[]>(api.cities);
  const [tab, setTab] = useState<Tab>((search.get('tab') as Tab) || 'journey');
  const [editing, setEditing] = useState(false);
  const [planning, setPlanning] = useState<'standard' | 'deep' | null>(null);
  const [planError, setPlanError] = useState<{ message: string; code?: string } | null>(() => {
    const flash = sessionStorage.getItem(FLASH_KEY);
    sessionStorage.removeItem(FLASH_KEY);
    return flash ? (JSON.parse(flash) as { message: string; code?: string }) : null;
  });
  const canEdit = hasRole(session, 'planner') && session.workspace.state === 'active';
  useDocumentTitle(detail.state.status === 'ready' ? detail.state.data.trip.title : 'Trip');

  if (detail.state.status === 'loading' || cities.state.status === 'loading') return <Loading />;
  if (detail.state.status === 'failed') return <LoadError error={detail.state.error} onRetry={() => void detail.reload()} />;
  if (cities.state.status === 'failed') return <LoadError error={cities.state.error} />;

  const data = detail.state.data;
  const city = cities.state.data.find((c) => c.id === data.trip.cityId) ?? cities.state.data[0]!;

  const replan = async (depth: 'standard' | 'deep') => {
    setPlanning(depth);
    setPlanError(null);
    try {
      await api.planTrip(id, depth);
      setVersion(undefined);
      await detail.reload();
      void refresh();
      setTab('plan');
    } catch (error) {
      setPlanError({ message: (error as Error).message, code: error instanceof ApiError ? error.code : undefined });
    } finally {
      setPlanning(null);
    }
  };

  if (editing) {
    return (
      <EditTrip
        detail={data}
        onCancel={() => setEditing(false)}
        onSaved={async (andPlan) => {
          setEditing(false);
          await detail.reload();
          if (andPlan) await replan(andPlan);
        }}
      />
    );
  }

  const latest = data.versions[0];
  const viewingOld = data.version !== null && latest && data.version !== latest.version;
  const planDraft = data.planDraft ?? data.draft;

  // The older single-city plan and its history only appear for trips that have one.
  const sections: Array<[Tab, string]> = [
    ['journey', 'Journey'],
    ['route', 'Reorder days and versions'],
    ...(data.plan ? ([['plan', 'Single-city plan']] as Array<[Tab, string]>) : []),
    ...(data.versions.length ? ([['history', `Single-city history (${data.versions.length})`]] as Array<[Tab, string]>) : []),
    ['share', `Share${data.shareLinks.length ? ` (${data.shareLinks.length})` : ''}`],
    ['feedback', 'After the trip'],
  ];

  if (tab === 'journey') {
    return (
      <div className="page page--journey">
        <Suspense fallback={<Loading label="Opening the journey…" />}>
        <JourneyTab tripId={id} draft={data.draft} canEdit={canEdit} onOpenTab={(key) => setTab(key as Tab)} shareCount={data.shareLinks.length} hasSinglePlan={Boolean(data.plan)} />
        </Suspense>
      </div>
    );
  }

  return (
    <div className="page">
      <header className="app-heading app-heading--trip">
        <div>
          <p className="eyebrow">
            <Link to="/app/trips">Trips</Link> / {city.name}
          </p>
          <h1>{data.trip.title}</h1>
          <p className="muted">
            {data.trip.clientName ? `${data.trip.clientName} · ` : ''}
            {formatDate(data.trip.startDate, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · {data.trip.days} day{data.trip.days === 1 ? '' : 's'} ·{' '}
            {data.draft.members.length} travellers
          </p>
          <div className="chip-row">
            {data.draft.members.map((member, index) => (
              <MemberChip key={member.key} name={member.name} index={index} />
            ))}
          </div>
        </div>
        {canEdit ? (
          <div className="button-row">
            <Button onClick={() => setEditing(true)}>Edit details</Button>
            {/* Single-city planning belongs to the single-city plan; the journey replans from its own page. */}
            {tab === 'plan' ? (
              <>
                <Button variant="primary" loading={planning === 'standard'} disabled={planning !== null} onClick={() => void replan('standard')}>
                  {data.trip.latestVersion ? 'Plan again' : 'Plan now'}
                </Button>
                <Button loading={planning === 'deep'} disabled={planning !== null} onClick={() => void replan('deep')}>
                  Deep plan
                </Button>
              </>
            ) : null}
          </div>
        ) : null}
      </header>

      {search.get('imported') === '1' ? <Notice tone="success">The plan you tried is saved here. Press “Plan now” to make it your first saved version.</Notice> : null}
      <ErrorOrUpgrade error={planError?.message ?? null} code={planError?.code} />
      {planning ? (
        <div className="notice notice--info" role="status">
          {planning === 'deep' ? 'Deep search: five times more rounds and traffic simulations. About half a minute.' : 'Searching day orders, rests and splits…'}
        </div>
      ) : null}

      <div className="tabs" role="tablist" aria-label="Trip sections">
        {sections.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className="tabs__tab" onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'plan' ? (
        data.plan ? (
          <>
            {viewingOld ? (
              <Notice tone="info">
                You are looking at version {data.version}.{' '}
                <Button size="sm" variant="tertiary" onClick={() => setVersion(undefined)}>
                  Back to the latest
                </Button>
              </Notice>
            ) : null}
            <TripTools tripId={id} canCalendar={session.entitlement.limits.calendarExport} />
            <PlanView state={{ status: 'ready', plan: data.plan }} draft={planDraft} city={city} embedded />
          </>
        ) : (
          <EmptyState title="Not planned yet" action={canEdit ? <Button variant="primary" onClick={() => void replan('standard')}>Plan now</Button> : undefined}>
            The details are saved. Planning takes a few seconds and uses one plan from this month’s allowance.
          </EmptyState>
        )
      ) : tab === 'route' ? (
        <ItineraryTab tripId={id} canEdit={canEdit} canCalendar={session.entitlement.limits.calendarExport} />
      ) : tab === 'history' ? (
        <History detail={data} onView={(v) => { setVersion(v); setTab('plan'); }} />
      ) : tab === 'share' ? (
        <SharePanel detail={data} canEdit={canEdit} onChanged={() => void detail.reload()} />
      ) : (
        <FeedbackPanel detail={data} canEdit={canEdit} onSaved={() => void detail.reload()} />
      )}

      {canEdit ? <DangerZone trip={data.trip} draft={data.draft} /> : null}
    </div>
  );
}

function TripTools({ tripId, canCalendar }: { tripId: string; canCalendar: boolean }) {
  return (
    <div className="trip-tools no-print">
      <Button size="sm" onClick={() => window.print()}>
        Print or save as PDF
      </Button>
      {canCalendar ? (
        <a className="button button--secondary button--sm" href={`/api/trips/${tripId}/calendar.ics`} download>
          Add to calendar (.ics)
        </a>
      ) : (
        <Link to="/app/settings/billing" className="button button--tertiary button--sm" title="Part of Yatri and Agency">
          Calendar export: Yatri
        </Link>
      )}
    </div>
  );
}

function EditTrip({ detail, onCancel, onSaved }: { detail: TripDetail; onCancel: () => void; onSaved: (andPlan: 'standard' | 'deep' | null) => void }) {
  const session = useSignedIn();
  const family = useLoad<SavedTraveller[]>(api.travellers, [session.workspace.id]);
  const [draft, setDraft] = useState<DraftTrip>(detail.draft);
  const [title, setTitle] = useState(detail.trip.title);
  const [clientName, setClientName] = useState(detail.trip.clientName ?? '');
  const { busy, error, run } = useAction();

  const save = (andPlan: 'standard' | 'deep' | null) =>
    void run(async () => {
      await api.updateTrip(detail.trip.id, { title, clientName: clientName || null, draft });
      onSaved(andPlan);
    });

  return (
    <div className="page">
      <header className="app-heading">
        <div>
          <p className="eyebrow">Editing</p>
          <h1>{detail.trip.title}</h1>
        </div>
        <div className="button-row">
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={() => save(null)}>
            Save without planning
          </Button>
        </div>
      </header>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Planner
        draft={draft}
        onChange={setDraft}
        onPlan={() => save(draft.depth)}
        family={family.state.status === 'ready' ? family.state.data : []}
        header={
          <div className="trip-meta rg-band">
            <Field label="Trip name">{(id) => <input id={id} className="input" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
            {session.workspace.kind === 'agency' ? <Field label="Client">{(id) => <input id={id} className="input" maxLength={80} value={clientName} onChange={(e) => setClientName(e.target.value)} />}</Field> : null}
          </div>
        }
      />
    </div>
  );
}

function History({ detail, onView }: { detail: TripDetail; onView: (version: number) => void }) {
  if (detail.versions.length === 0) return <EmptyState title="No plans yet">Each time you plan, the result is kept here so you can compare.</EmptyState>;
  const latest = detail.versions[0]!.summary;
  const delta = (value: number, base: number | undefined) => {
    if (base === undefined || value === base) return null;
    return <span className={value > base ? 'delta delta--up' : 'delta delta--down'}>{value > base ? `+${value - base}` : value - base}</span>;
  };
  return (
    <div className="table-wrap rg-card">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Version</th>
            <th scope="col">Made</th>
            <th scope="col">Search</th>
            <th scope="col">Average fit</th>
            <th scope="col">Lowest fit</th>
            <th scope="col">Splits</th>
            <th scope="col">All stops on time</th>
            <th scope="col">
              <span className="visually-hidden">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {detail.versions.map((entry) => (
            <tr key={entry.version} aria-current={entry.version === detail.version ? 'true' : undefined}>
              <th scope="row">v{entry.version}</th>
              <td>
                {timeAgo(entry.createdAt)}
                <span className="meta"> · {entry.createdBy}</span>
              </td>
              <td>{entry.depth === 'deep' ? <Badge tone="split">Deep</Badge> : 'Standard'}</td>
              <td>
                {entry.summary?.averageFit ?? '–'} {entry.summary && entry !== detail.versions[0] ? delta(entry.summary.averageFit, latest?.averageFit) : null}
              </td>
              <td>{entry.summary?.lowestFit ?? '–'}</td>
              <td>{entry.summary?.splits ?? '–'}</td>
              <td>{entry.summary ? `${entry.summary.onTimePercent}%` : '–'}</td>
              <td>
                <Button size="sm" variant="tertiary" onClick={() => onView(entry.version)}>
                  View
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="meta table-note">Lowest fit is the person having the worst trip. Raahgir’s search protects that number first; compare it across versions.</p>
    </div>
  );
}

function SharePanel({ detail, canEdit, onChanged }: { detail: TripDetail; canEdit: boolean; onChanged: () => void }) {
  const [expiry, setExpiry] = useState<string>('30');
  const { busy, error, run } = useAction();
  const origin = window.location.origin;
  if (!detail.plan) return <EmptyState title="Plan first, then share">A share link shows the latest plan, read-only.</EmptyState>;

  return (
    <div className="stack">
      <section className="panel rg-band">
        <div className="panel__heading">
          <h2>Share with the family</h2>
          <p className="muted">Anyone with the link sees the latest plan, read-only. It shows first names only, never tastes, tolerances or answers. You can turn a link off at any time.</p>
        </div>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {canEdit ? (
          <div className="share-create">
            <Field label="Link works for">
              {(id) => (
                <select id={id} className="input" value={expiry} onChange={(e) => setExpiry(e.target.value)}>
                  <option value="7">7 days</option>
                  <option value="30">30 days</option>
                  <option value="90">90 days</option>
                  <option value="never">Until I turn it off</option>
                </select>
              )}
            </Field>
            <Button
              variant="primary"
              loading={busy}
              onClick={() =>
                void run(async () => {
                  await api.share(detail.trip.id, expiry === 'never' ? null : Number(expiry));
                  onChanged();
                })
              }
            >
              Create link
            </Button>
          </div>
        ) : null}
      </section>
      {detail.shareLinks.map((link) => {
        const url = `${origin}/s/${link.token}`;
        const text = encodeURIComponent(`Our ${detail.trip.title} plan, hour by hour: ${url}`);
        return (
          <article key={link.id} className="share-link rg-card">
            <CopyField value={url} label="Share link" />
            <p className="meta">
              Made {timeAgo(link.createdAt)} · {link.views} view{link.views === 1 ? '' : 's'} · {link.expired ? 'expired' : link.expiresAt ? `works until ${formatWhen(link.expiresAt)}` : 'no expiry'}
            </p>
            <div className="button-row">
              <a className="button button--secondary button--sm" href={`https://wa.me/?text=${text}`} target="_blank" rel="noreferrer">
                Send on WhatsApp
              </a>
              <a className="button button--tertiary button--sm" href={url} target="_blank" rel="noreferrer">
                Open
              </a>
              {canEdit ? (
                <Button size="sm" variant="danger" onClick={() => void api.revokeShare(detail.trip.id, link.id).then(onChanged)}>
                  Turn off
                </Button>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function FeedbackPanel({ detail, canEdit, onSaved }: { detail: TripDetail; canEdit: boolean; onSaved: () => void }) {
  const planDraft = detail.planDraft ?? detail.draft;
  const version = detail.version ?? 0;
  const stops = useMemo(
    () =>
      (detail.plan?.days ?? []).flatMap((day) =>
        day.items.flatMap((item) => {
          if (item.kind !== 'visit') return [];
          const all = planDraft.members.map((m, index) => ({ name: m.name, id: `m${index}` }));
          const side = new Set(item.split?.memberIds ?? []);
          const entries = [{ placeId: item.placeId, name: item.name, category: item.category, people: all.filter((p) => !side.has(p.id)).map((p) => p.name) }];
          if (item.split?.placeId) entries.push({ placeId: item.split.placeId, name: item.split.activity, category: item.category, people: all.filter((p) => side.has(p.id)).map((p) => p.name) });
          return entries;
        }),
      ),
    [detail.plan, planDraft],
  );
  const initial = useMemo(() => {
    const map: Record<string, number> = {};
    detail.feedback.filter((f) => f.version === version).forEach((f) => (map[`${f.placeId}|${f.traveller}`] = f.rating));
    return map;
  }, [detail.feedback, version]);
  const [ratings, setRatings] = useState(initial);
  const [consent, setConsent] = useState(detail.feedback.some((f) => f.consent));
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();

  if (!detail.plan) return <EmptyState title="Nothing to rate yet">After the trip, rate each stop for each person here.</EmptyState>;

  return (
    <section className="panel rg-card">
      <div className="panel__heading">
        <h2>How did it go?</h2>
        <p className="muted">Rate each stop for each person, 1 to 5. It takes a minute and helps you plan the next trip. With your permission, it also tunes Raahgir’s energy and taste models for everyone.</p>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {saved ? <Notice tone="success">Thank you. Feedback saved.</Notice> : null}
      <div className="feedback">
        {stops.map((stop) => (
          <div key={stop.placeId} className="feedback__stop">
            <div>
              <strong>{stop.name}</strong>
              <span className="meta"> · {CATEGORY_LABELS[stop.category]}</span>
            </div>
            <div className="feedback__people">
              {stop.people.map((person) => {
                const key = `${stop.placeId}|${person}`;
                return (
                  <label key={key} className="feedback__person">
                    <span>{person}</span>
                    <select className="input input--sm" disabled={!canEdit} value={ratings[key] ?? ''} onChange={(e) => setRatings({ ...ratings, [key]: Number(e.target.value) })}>
                      <option value="">–</option>
                      <option value="5">5 loved it</option>
                      <option value="4">4 liked it</option>
                      <option value="3">3 fine</option>
                      <option value="2">2 not much</option>
                      <option value="1">1 hated it</option>
                    </select>
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={consent} disabled={!canEdit} onChange={(e) => setConsent(e.target.checked)} />
        <span>Raahgir may use these ratings, without names, to improve its models.</span>
      </label>
      {canEdit ? (
        <div className="action-bar">
          <Button
            variant="primary"
            loading={busy}
            disabled={Object.keys(ratings).length === 0}
            onClick={() =>
              void run(async () => {
                const entries = Object.entries(ratings)
                  .filter(([, rating]) => rating >= 1)
                  .map(([key, rating]) => {
                    const [placeId, traveller] = key.split('|') as [string, string];
                    return { version, placeId, traveller, rating, note: null, consent };
                  });
                await api.saveFeedback(detail.trip.id, entries);
                setSaved(true);
                onSaved();
              })
            }
          >
            Save feedback
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function DangerZone({ trip, draft }: { trip: TripCard; draft: DraftTrip }) {
  const [confirm, setConfirm] = useState(false);
  const [savedPeople, setSavedPeople] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const unsaved = draft.members.filter((member) => !/^trv_[^:]+:/.test(member.key));

  return (
    <section className="trip-actions no-print" aria-label="More actions">
      {error ? <ErrorOrUpgrade error={error} code={error.includes('saves up to') ? 'upgrade_required' : undefined} /> : null}
      {savedPeople ? <Notice tone="success">{savedPeople}</Notice> : null}
      <div className="button-row">
        {unsaved.length > 0 ? (
          <Button
            size="sm"
            loading={busy}
            onClick={() =>
              void run(async () => {
                for (const member of unsaved) await api.saveTraveller({ ...member, key: newMember(member.ageBand, []).key }, null);
                setSavedPeople(`${unsaved.map((m) => m.name).join(', ')} saved to your family. Next trip, add them with one tap.`);
              })
            }
          >
            Save {unsaved.length === 1 ? unsaved[0]!.name : `${unsaved.length} travellers`} to family
          </Button>
        ) : null}
        <Button size="sm" onClick={() => void run(async () => navigate(`/app/trips/${(await api.duplicateTrip(trip.id)).id}`))}>
          Duplicate
        </Button>
        <Button size="sm" onClick={() => void run(async () => { await api.archiveTrip(trip.id, !trip.archived); navigate('/app/trips'); })}>
          {trip.archived ? 'Restore from archive' : 'Archive'}
        </Button>
        <Button size="sm" variant="danger" onClick={() => setConfirm(true)}>
          Delete trip
        </Button>
      </div>
      {confirm ? (
        <Modal
          title="Delete this trip?"
          onClose={() => setConfirm(false)}
          footer={
            <>
              <Button onClick={() => setConfirm(false)}>Keep it</Button>
              <Button variant="danger" loading={busy} onClick={() => void run(async () => { await api.deleteTrip(trip.id); navigate('/app/trips'); })}>
                Delete for everyone
              </Button>
            </>
          }
        >
          <p>
            “{trip.title}”, every plan version, its share links and feedback will be deleted for everyone in this workspace. This cannot be undone. Archive it instead if
            you may want it later.
          </p>
        </Modal>
      ) : null}
    </section>
  );
}
