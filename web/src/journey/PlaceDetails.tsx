import { useEffect, useRef, type ReactNode } from 'react';
import type { CitySummary, PlaceCard, PlacePhoto } from '../api';
import type { DraftMember } from '../draft';
import { CATEGORY_LABELS } from '../labels';
import { Basis, Framed } from './Chrome';
import { fitFor, openNow, quietHour, rupees, useWeather, weatherLine } from './lib';

/**
 * Everything a family asks about one place, in the order they ask it: what it is, why people
 * come, what not to miss, when to go, what to wear, what to eat nearby, and whether it suits
 * each of them. Facts that change (open now, weather) say whether they are live, a forecast
 * or typical.
 */
export function PlaceDetails({ place, city, members, date, compact = false }: { place: PlaceCard; city: CitySummary | undefined; members: DraftMember[]; date: string; compact?: boolean }) {
  const guide = place.guide;
  const open = openNow(place);
  const quiet = quietHour(place);
  const weather = useWeather(city ? { lat: place.lat, lng: place.lng } : null, [date], city?.id);
  const day = weather?.[0];
  const eat = [...(guide?.eat ?? []), ...(place.nearbyFood ?? []).slice(0, compact ? 1 : 3).map((food) => `${food.name}, ${food.km < 1 ? `${Math.round(food.km * 1000)} m` : `${food.km} km`}${food.pureVeg ? ', pure veg' : ''}`)];

  return (
    <div className={`c-details${compact ? ' c-details--compact' : ''}`}>
      <p className="c-details__summary">{guide?.summary ?? place.description}</p>
      <dl className="c-details__list">
        {guide ? <Row term="Why it is famous">{guide.famousFor}</Row> : null}
        {guide && guide.dontMiss.length > 0 ? (
          <Row term="Do not miss">
            <ul>
              {guide.dontMiss.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </Row>
        ) : null}
        <Row term="Best time">
          {guide?.bestTime ?? (quiet ? <>Usually quietest around {quiet}. <Basis kind="typical" /></> : 'Any time it is open.')}
        </Row>
        {guide?.wear ? <Row term="What to wear">{guide.wear}</Row> : null}
        {eat.length > 0 ? <Row term="Eat nearby">{eat.join('; ')}</Row> : null}
        {members.length > 0 ? (
          <Row term="For your family">
            <ul className="c-fit">
              {members.map((member) => {
                const fit = fitFor(place, member);
                return (
                  <li key={member.key} className={`c-fit--${fit.fit.replace(' ', '-')}`}>
                    <strong>{member.name}</strong> {fit.fit}. <span className="c-details__soft">{fit.why}</span>
                  </li>
                );
              })}
            </ul>
            {guide?.familyNote && !compact ? <p className="c-details__soft">{guide.familyNote}</p> : null}
          </Row>
        ) : null}
      </dl>
      <div className="c-facts">
        <span className={open.open ? 'c-facts__open' : 'c-facts__closed'}>{open.text}</span>
        <span>{place.ticketInr > 0 ? `${rupees(place.ticketInr)} a ticket` : 'No ticket'}</span>
        {day ? (
          <span>
            {weatherLine(day)} <Basis kind={day.basis} />
          </span>
        ) : null}
        <span>{CATEGORY_LABELS[place.category]}</span>
      </div>
      {!compact ? (
        <p className="c-details__trust">
          {place.trust === 'verified' ? 'Timings and ticket checked against an official source.' : 'Timings and ticket are curated by hand and not yet checked against an official source. Confirm on the day.'}
        </p>
      ) : null}
    </div>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="c-details__row">
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** The place sheet: a side panel on wide screens, a sheet from the bottom on phones. */
export function PlaceSheet({
  place,
  photo,
  city,
  members,
  date,
  inPlan,
  action,
  onClose,
}: {
  place: PlaceCard;
  photo: PlacePhoto | null | undefined;
  city: CitySummary | undefined;
  members: DraftMember[];
  date: string;
  inPlan?: string;
  action?: ReactNode;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', escape);
    panel.current?.focus();
    return () => document.removeEventListener('keydown', escape);
  }, [onClose]);
  const crowdMax = Math.max(0.01, ...place.crowd);
  return (
    <div className="c-sheet" role="dialog" aria-modal="true" aria-label={place.name}>
      <button type="button" className="c-sheet__scrim" aria-label="Close" onClick={onClose} />
      <div className="c-sheet__panel" ref={panel} tabIndex={-1}>
        <button type="button" className="c-sheet__close" onClick={onClose}>
          Close
        </button>
        <Framed photo={photo} alt={place.name} ratio="3 / 2" className="c-sheet__photo" />
        {photo ? (
          <p className="c-sheet__credit">
            Photo:{' '}
            <a href={photo.page} target="_blank" rel="noreferrer">
              {photo.author}
            </a>
            , {photo.license}, Wikimedia Commons
          </p>
        ) : null}
        <div className="c-sheet__head">
          <p className="c-aside">{place.area}{city ? `, ${city.name}` : ''}</p>
          <h2>{place.name}</h2>
          {inPlan ? <p className="c-sheet__when">{inPlan}</p> : null}
        </div>
        <PlaceDetails place={place} city={city} members={members} date={date} />
        <figure className="c-crowd" aria-label="Typical crowd through the day">
          <div className="c-crowd__bars">
            {place.crowd.slice(6, 22).map((value, index) => {
              const hour = index + 6;
              const open = place.windows.some((window) => hour * 60 >= window.open && hour * 60 < window.close);
              return <span key={hour} className={open ? '' : 'is-closed'} style={{ height: `${Math.max(6, (value / crowdMax) * 100)}%` }} title={`${hour}:00`} />;
            })}
          </div>
          <figcaption>
            <span>6 am</span>
            <span>
              Typical crowd, not a live count <Basis kind="typical" />
            </span>
            <span>10 pm</span>
          </figcaption>
        </figure>
        {action ? <div className="c-sheet__action">{action}</div> : null}
      </div>
    </div>
  );
}
