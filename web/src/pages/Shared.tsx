import { api, type SharedTrip as SharedTripData } from '../api';
import { Link, useDocumentTitle } from '../router';
import { Loading, useLoad } from '../components/kit';
import { MemberChip } from '../components/ui';
import { Logo } from '../components/Shell';
import { formatDate } from '../labels';
import { PlanView } from './PlanView';

/** The read-only page a family opens from WhatsApp. Agencies on the Agency plan see their own brand. */
export function SharedTrip({ token }: { token: string }) {
  const { state } = useLoad<SharedTripData>(() => api.shared(token), [token]);
  useDocumentTitle(state.status === 'ready' ? state.data.title : 'Shared trip');

  if (state.status === 'loading') return <div className="content"><Loading label="Opening the plan…" /></div>;
  if (state.status === 'failed') {
    return (
      <div className="content">
        <div className="rg-empty rg-card empty">
          <h1>This plan is not available</h1>
          <p>{state.error.message}</p>
          <Link to="/" className="button button--primary">
            What is Raahgir?
          </Link>
        </div>
      </div>
    );
  }

  const trip = state.data;
  const lastDay = trip.plan.days.at(-1)!;
  const brandStyle = trip.brand?.color ? { borderTopColor: trip.brand.color } : undefined;
  return (
    <div className="shared">
      <header className="shared__brand" style={brandStyle}>
        <div className="shared__brand-inner">
          {trip.brand ? (
            <span className="shared__agency">
              <strong>{trip.brand.name}</strong>
              {trip.brand.phone ? <a href={`tel:${trip.brand.phone.replace(/\s/g, '')}`}>{trip.brand.phone}</a> : null}
            </span>
          ) : (
            <Link to="/" className="brand">
              <Logo />
              <span className="wordmark">Raahgir</span>
            </Link>
          )}
          <button type="button" className="button button--secondary button--sm no-print" onClick={() => window.print()}>
            Print
          </button>
        </div>
      </header>
      <main className="content">
        <div className="page">
          <section className="page-intro page-intro--hero rg-hero rg-hero--compact">
            <div className="page-intro__text">
              <p className="page-intro__eyebrow">
                {trip.cityName} · {formatDate(trip.plan.startDate, { weekday: 'short', day: 'numeric', month: 'short' })} to {formatDate(lastDay.date, { weekday: 'short', day: 'numeric', month: 'short' })}
              </p>
              <h1>{trip.title}</h1>
              <div className="chip-row">
                {trip.travellers.map((person, index) => (
                  <MemberChip key={`${person.name}-${index}`} name={person.name} index={index} />
                ))}
              </div>
            </div>
          </section>
          <PlanView state={{ status: 'ready', plan: trip.plan }} draft={{ depth: trip.plan.depth, members: trip.travellers }} city={{ name: trip.cityName, places: [] }} embedded />
        </div>
      </main>
      <footer className="shared__footer no-print">
        {trip.brand ? <span className="meta">Planned with Raahgir for {trip.brand.name}</span> : null}
        <Link to="/" className="button button--primary button--sm">
          Plan your own family trip free
        </Link>
      </footer>
    </div>
  );
}
