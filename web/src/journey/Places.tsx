import { useEffect, useMemo, useRef, useState } from 'react';
import type { CitySummary, PlaceCard } from '../api';
import type { DraftTrip } from '../draft';
import { Link, navigate, useDocumentTitle } from '../router';
import { Framed, JourneyHeader, PhotoCredits, Star } from './Chrome';
import { markComposed, readDraft, writeDraft } from './flow';
import { isLandmark, memberInk, nameList, useCities, usePhotos } from './lib';
import { PlaceDetails, PlaceSheet } from './PlaceDetails';

/** The cities offered first: the classic circuit from wherever the family starts. */
const CIRCUIT = ['jaipur', 'pushkar-ajmer', 'udaipur', 'jodhpur', 'jaisalmer'];

/**
 * The must-see picker. Simple photo cards, landmarks first; hovering one (or focusing it) opens
 * a detailed card, and a tap on a phone opens the full place sheet. Picks are for everyone or
 * for one person ("Choosing for"), so the planner can split the group when only Riya wants the
 * ramparts.
 */
export function Places() {
  useDocumentTitle('Choose places');
  const { cities, error } = useCities();
  const [draft, setDraft] = useState<DraftTrip>(readDraft);
  const [cityId, setCityId] = useState(draft.cityId);
  const [chooser, setChooser] = useState<string>('everyone');
  const [hovered, setHovered] = useState<{ id: string; side: 'left' | 'right' } | null>(null);
  const [sheet, setSheet] = useState<string | null>(null);
  const hoverTimer = useRef<number | null>(null);

  useEffect(() => writeDraft(draft), [draft]);

  const orderedCities = useMemo(() => {
    if (!cities) return [];
    const order = [...(draft.cityIds ?? []), draft.cityId, ...CIRCUIT, ...cities.map((city) => city.id)];
    return [...new Set(order)].map((id) => cities.find((city) => city.id === id)).filter((city): city is CitySummary => Boolean(city));
  }, [cities, draft.cityId, draft.cityIds]);
  const city = orderedCities.find((entry) => entry.id === cityId) ?? orderedCities[0];
  const places = useMemo(
    () => (city ? [...city.places].filter((place) => place.category !== 'food').sort((a, b) => b.popularity - a.popularity || a.name.localeCompare(b.name)) : []),
    [city],
  );
  const photos = usePhotos(places.map((place) => place.id), 640);
  const allPlaces = useMemo(() => new Map((cities ?? []).flatMap((entry) => entry.places.map((place) => [place.id, { place, city: entry }] as const))), [cities]);

  const pickedBy = (placeId: string): string[] => {
    const names: string[] = [];
    if (draft.mustSee.includes(placeId)) names.push('everyone');
    for (const member of draft.members) if (member.mustSee?.includes(placeId)) names.push(member.key);
    return names;
  };

  const toggle = (placeId: string) => {
    setDraft((picked) => {
      // A must-see in a city the family did not list adds that city to the end of their route.
      const placeCity = cities?.find((entry) => entry.places.some((place) => place.id === placeId))?.id;
      const current = picked.cityIds?.length && placeCity && !picked.cityIds.includes(placeCity) ? { ...picked, cityIds: [...picked.cityIds, placeCity] } : picked;
      if (chooser === 'everyone') {
        const has = current.mustSee.includes(placeId);
        return { ...current, mustSee: has ? current.mustSee.filter((id) => id !== placeId) : [...current.mustSee, placeId] };
      }
      return {
        ...current,
        members: current.members.map((member) => {
          if (member.key !== chooser) return member;
          const list = member.mustSee ?? [];
          return { ...member, mustSee: list.includes(placeId) ? list.filter((id) => id !== placeId) : [...list, placeId] };
        }),
      };
    });
  };

  const chosenIds = [...new Set([...draft.mustSee, ...draft.members.flatMap((member) => member.mustSee ?? [])])];
  const chosenNames = chosenIds.map((id) => allPlaces.get(id)?.place.name).filter((name): name is string => Boolean(name));

  const showHover = (id: string, element: HTMLElement) => {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    const rect = element.getBoundingClientRect();
    const side = rect.left + rect.width / 2 > window.innerWidth / 2 ? 'left' : 'right';
    hoverTimer.current = window.setTimeout(() => setHovered({ id, side }), 160);
  };
  const hideHover = () => {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setHovered(null), 120);
  };

  const sheetPlace = sheet ? allPlaces.get(sheet) : undefined;
  const chooserName = chooser === 'everyone' ? 'everyone' : (draft.members.find((member) => member.key === chooser)?.name ?? 'everyone');

  return (
    <div className="c-page c-places">
      <JourneyHeader />
      <section className="c-places__intro">
        <p className="c-steps">
          <Link to="/">Your trip</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="step">Places</span>
          <span aria-hidden="true">/</span>
          <span>Routes</span>
        </p>
        <h1>Choose what you must see</h1>
        <p className="c-aside">The places people come for are first. Add the ones you cannot miss; the plan fills the rest by what your family likes.</p>
      </section>

      {error ? <p className="c-error">{error.message}</p> : null}
      {!cities ? <p className="c-loading">Opening the catalogue…</p> : null}

      {cities ? (
        <>
          <div className="c-places__controls">
            <nav className="c-tabs" aria-label="City">
              {orderedCities.map((entry) => {
                const count = entry.places.filter((place) => chosenIds.includes(place.id)).length;
                return (
                  <button key={entry.id} type="button" className={entry.id === city?.id ? 'is-current' : ''} aria-current={entry.id === city?.id} onClick={() => setCityId(entry.id)}>
                    {entry.name}
                    {count > 0 ? <span className="c-tabs__count">{count}</span> : null}
                  </button>
                );
              })}
            </nav>
            <div className="c-chooser" role="group" aria-label="Choosing for">
              <span className="c-chooser__label">Choosing for</span>
              <button type="button" className={`c-chip${chooser === 'everyone' ? ' is-on' : ''}`} aria-pressed={chooser === 'everyone'} onClick={() => setChooser('everyone')}>
                Everyone
              </button>
              {draft.members.map((member, index) => (
                <button key={member.key} type="button" className={`c-chip${chooser === member.key ? ' is-on' : ''}`} aria-pressed={chooser === member.key} onClick={() => setChooser(member.key)}>
                  <span className="c-dot" style={{ background: memberInk(index) }} />
                  {member.name}
                </button>
              ))}
            </div>
          </div>

          <p className={`c-adding${chooser === 'everyone' ? '' : ' is-person'}`} role="status">
            {chooser === 'everyone' ? (
              'Adding for everyone.'
            ) : (
              <>
                Adding for <strong>{chooserName}</strong> only. The others do something else nearby at that time.{' '}
                <button type="button" className="c-link" onClick={() => setChooser('everyone')}>
                  Back to everyone
                </button>
              </>
            )}
          </p>
          <ul className="c-cards">
            {places.map((place) => {
              const by = pickedBy(place.id);
              const mine = chooser === 'everyone' ? by.includes('everyone') : by.includes(chooser);
              const who = by.map((key) => (key === 'everyone' ? 'everyone' : (draft.members.find((member) => member.key === key)?.name ?? ''))).filter(Boolean);
              return (
                <li
                  key={place.id}
                  className={`c-card${by.length ? ' is-chosen' : ''}`}
                  onMouseEnter={(event) => showHover(place.id, event.currentTarget)}
                  onMouseLeave={hideHover}
                  onFocus={(event) => showHover(place.id, event.currentTarget)}
                  onBlur={hideHover}
                >
                  <button type="button" className="c-card__open" onClick={() => setSheet(place.id)} aria-label={`About ${place.name}`}>
                    <Framed photo={photos.get(place.id)} alt={place.name} ratio="4 / 3" />
                    <span className="c-card__name">{place.name}</span>
                    <span className="c-card__meta">
                      {isLandmark(place) ? (
                        <span className="c-card__landmark">
                          <Star size={11} /> Landmark
                        </span>
                      ) : null}
                      <span>{place.area}</span>
                    </span>
                  </button>
                  <button type="button" className={`c-card__add${mine ? ' is-added' : ''}`} aria-pressed={mine} onClick={() => toggle(place.id)} aria-label={`${mine ? 'Remove' : 'Add'} ${place.name} for ${chooserName}`}>
                    <span aria-hidden="true">{mine ? '✓' : '+'}</span>
                    {mine ? 'Added' : 'Add'}
                  </button>
                  {who.length ? <span className="c-card__who">Chosen for {nameList(who)}</span> : null}
                  {hovered?.id === place.id ? (
                    <HoverCard place={place} city={city} draft={draft} side={hovered.side} onEnter={() => hoverTimer.current && window.clearTimeout(hoverTimer.current)} onLeave={hideHover} />
                  ) : null}
                </li>
              );
            })}
          </ul>
          <footer className="c-footnote">
            <PhotoCredits photos={[...photos.values()]} />
          </footer>
        </>
      ) : null}

      <div className="c-dock" role="region" aria-label="Your choices">
        <div className="c-dock__inner">
          <p>
            {chosenNames.length === 0 ? (
              <span className="c-aside">Nothing chosen yet. That is fine: the landmarks go in anyway.</span>
            ) : (
              <>
                <strong>{chosenNames.length} chosen.</strong> <span className="c-dock__names">{chosenNames.slice(0, 5).join(', ')}{chosenNames.length > 5 ? ` and ${chosenNames.length - 5} more` : ''}</span>
              </>
            )}
          </p>
          <button
            type="button"
            className="c-button"
            onClick={() => {
              markComposed(draft);
              navigate('/plan/routes');
            }}
          >
            See three routes
          </button>
        </div>
      </div>

      {sheetPlace ? (
        <PlaceSheet
          place={sheetPlace.place}
          photo={photos.get(sheetPlace.place.id)}
          city={sheetPlace.city}
          members={draft.members}
          date={draft.startDate}
          onClose={() => setSheet(null)}
          action={
            <button type="button" className="c-button" onClick={() => toggle(sheetPlace.place.id)}>
              {(chooser === 'everyone' ? pickedBy(sheetPlace.place.id).includes('everyone') : pickedBy(sheetPlace.place.id).includes(chooser)) ? `Remove for ${chooserName}` : `Add for ${chooserName}`}
            </button>
          }
        />
      ) : null}
    </div>
  );
}

function HoverCard({ place, city, draft, side, onEnter, onLeave }: { place: PlaceCard; city: CitySummary | undefined; draft: DraftTrip; side: 'left' | 'right'; onEnter: () => void; onLeave: () => void }) {
  return (
    <div className={`c-hover c-hover--${side}`} role="tooltip" onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <h3>{place.name}</h3>
      <PlaceDetails place={place} city={city} members={draft.members} date={draft.startDate} compact />
    </div>
  );
}
