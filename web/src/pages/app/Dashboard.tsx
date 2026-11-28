import { api, type SavedTraveller, type TripCard } from '../../api';
import { Link, useDocumentTitle, useLocation } from '../../router';
import { hasRole, useSignedIn } from '../../session';
import { Badge, EmptyState, Loading, LoadError, Stat, UsageMeter, formatWhen, timeAgo, useLoad } from '../../components/kit';
import { formatDate } from '../../labels';

export function TripTile({ trip }: { trip: TripCard }) {
  const summary = trip.summary;
  return (
    <Link to={`/app/trips/${trip.id}`} className="trip-tile rg-card" data-cat="heritage">
      <div className="trip-tile__top">
        <span className="rg-chip" data-cat="heritage">
          {trip.cityName}
        </span>
        {trip.latestVersion === 0 ? <Badge tone="warning">Not planned yet</Badge> : summary?.depth === 'deep' ? <Badge tone="split">Deep plan</Badge> : null}
      </div>
      <h3>{trip.title}</h3>
      <p className="meta">
        {trip.clientName ? `${trip.clientName} · ` : ''}
        {formatDate(trip.startDate, { day: 'numeric', month: 'short', year: 'numeric' })} · {trip.days} day{trip.days === 1 ? '' : 's'}
      </p>
      {summary ? (
        <dl className="trip-tile__facts">
          <div>
            <dt>Fit</dt>
            <dd>{summary.averageFit}</dd>
          </div>
          <div>
            <dt>Lowest</dt>
            <dd>{summary.lowestFit}</dd>
          </div>
          <div>
            <dt>Splits</dt>
            <dd>{summary.splits}</dd>
          </div>
          <div>
            <dt>On time</dt>
            <dd>{summary.onTimePercent}%</dd>
          </div>
        </dl>
      ) : null}
      <p className="meta trip-tile__foot">
        {summary ? summary.travellers.join(', ') : 'Open to plan'} · updated {timeAgo(trip.updatedAt)}
      </p>
    </Link>
  );
}

export function Dashboard() {
  useDocumentTitle('Dashboard');
  const session = useSignedIn();
  const { search } = useLocation();
  const trips = useLoad<TripCard[]>(() => api.trips(), [session.workspace.id]);
  const family = useLoad<SavedTraveller[]>(api.travellers, [session.workspace.id]);
  const { usage, entitlement } = session;
  const canPlan = hasRole(session, 'planner');
  const agency = session.workspace.kind === 'agency';

  const tripList = trips.state.status === 'ready' ? trips.state.data : [];
  const planned = tripList.filter((trip) => trip.latestVersion > 0);
  const upcoming = tripList.filter((trip) => trip.startDate >= new Date().toISOString().slice(0, 10)).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const checklist = [
    { done: family.state.status === 'ready' && family.state.data.length > 0, label: agency ? 'Save your first client traveller' : 'Save your family once', to: '/app/family' },
    { done: planned.length > 0, label: 'Plan your first trip', to: '/app/trips/new' },
    { done: usage.seats.used > 1, label: agency ? 'Invite your team' : 'Invite someone in the family to plan with you', to: '/app/settings/workspace' },
    { done: session.user.emailVerified, label: 'Confirm your email', to: '/app/profile' },
  ];
  const showChecklist = search.get('welcome') === '1' || checklist.filter((item) => item.done).length < 2;

  return (
    <div className="page">
      <header className="app-heading">
        <div>
          <p className="eyebrow">{session.workspace.name}</p>
          <h1>Namaste, {session.user.name.split(' ')[0]}</h1>
          <p className="muted">{upcoming ? `Next trip: ${upcoming.title}, ${formatDate(upcoming.startDate, { weekday: 'short', day: 'numeric', month: 'short' })}.` : 'Where is the family going next?'}</p>
        </div>
        {canPlan ? (
          <Link to="/app/trips/new" className="button button--primary">
            Plan a new trip
          </Link>
        ) : null}
      </header>

      {showChecklist ? (
        <section className="checklist-card rg-band" aria-labelledby="getting-started">
          <h2 id="getting-started">Getting started</h2>
          <ol className="todo">
            {checklist.map((item) => (
              <li key={item.label} className={item.done ? 'todo__item todo__item--done' : 'todo__item'}>
                <span className="todo__mark" aria-hidden="true">
                  {item.done ? ' ' : ''}
                </span>
                {item.done ? <span>{item.label}</span> : <Link to={item.to}>{item.label}</Link>}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <div className="stats-grid">
        <Stat label="Trips" value={tripList.length} hint={`${planned.length} planned`} />
        <Stat label={agency ? 'Saved travellers' : 'Family profiles'} value={usage.savedTravellers.used} hint={`of ${usage.savedTravellers.limit.toLocaleString('en-IN')} on ${entitlement.planName}`} />
        <Stat label="Deep plans left" value={Math.max(0, usage.deep.limit - usage.deep.used) + usage.deepCredits} hint={usage.deepCredits ? `${usage.deepCredits} from Trip passes` : entitlement.planId === 'free' ? 'Buy a Trip pass' : 'this month'} />
        <Stat label="Plan" value={entitlement.planName} hint={entitlement.periodEnd ? `until ${formatWhen(entitlement.periodEnd)}` : 'free forever'} />
      </div>

      <section className="panel rg-card" aria-labelledby="usage-title">
        <div className="panel__heading panel__heading--row">
          <h2 id="usage-title">This month</h2>
          <Link to="/app/settings/billing" className="button button--tertiary button--sm">
            Plan & billing
          </Link>
        </div>
        <div className="usage-grid">
          <UsageMeter label="Standard plans" used={usage.standard.used} limit={usage.standard.limit} extra={`Resets on the 1st (IST). Longest trip: ${entitlement.limits.maxDays} days.`} />
          <UsageMeter label="Deep plans" used={usage.deep.used} limit={usage.deep.limit} extra={usage.deepCredits ? `+ ${usage.deepCredits} Trip pass credits that never expire` : undefined} />
          <UsageMeter label="People in this workspace" used={usage.seats.used} limit={usage.seats.limit} />
        </div>
      </section>

      <section aria-labelledby="recent-title">
        <div className="panel__heading panel__heading--row">
          <h2 id="recent-title">Recent trips</h2>
          <Link to="/app/trips" className="button button--tertiary button--sm">
            All trips
          </Link>
        </div>
        {trips.state.status === 'loading' ? (
          <Loading />
        ) : trips.state.status === 'failed' ? (
          <LoadError error={trips.state.error} onRetry={() => void trips.reload()} />
        ) : tripList.length === 0 ? (
          <EmptyState
            title="No trips yet"
            action={
              canPlan ? (
                <Link to="/app/trips/new" className="button button--primary">
                  Plan your first trip
                </Link>
              ) : undefined
            }
          >
            A first plan for Jaipur, Udaipur or any Rajasthan city takes about two minutes: who is going, six quick taps each, and Raahgir does the rest.
          </EmptyState>
        ) : (
          <div className="trip-grid">
            {tripList.slice(0, 6).map((trip) => (
              <TripTile key={trip.id} trip={trip} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
