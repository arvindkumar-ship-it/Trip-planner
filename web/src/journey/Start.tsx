import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { AgeBand } from '@raahgir/engine';
import { newMember, type DraftMember, type DraftTrip } from '../draft';
import { navigate, useDocumentTitle } from '../router';
import { BUDGET_TEXT, FEELS, feelsOf, gatewayOf, ORIGINS, readDraft, withFeels, writeDraft } from './flow';
import { Framed, JourneyHeader, Ornament, PhotoCredits } from './Chrome';
import { addDays, dateRange, indiaNow, nameList, useCities, usePhotos } from './lib';
import type { CitySummary } from '../api';

const AGE_TEXT: Record<AgeBand, string> = { senior: 'Grandparent', adult: 'Adult', teen: 'Teenager', child: 'Child' };
const MAX_DAYS = 10;

/**
 * The fewest days that fit `cities` cities. It mirrors the planner's route rules (catalog
 * route.ts): at least two nights in each city, and at most one city up to 4 days, three up to 7,
 * four up to 12.
 */
export function daysFor(cities: number): number {
  if (cities <= 1) return 1;
  const maxBases = (days: number) => (days <= 4 ? 1 : days <= 7 ? 3 : days <= 12 ? 4 : days <= 16 ? 5 : 6);
  for (let days = 2; days <= 30; days++) if (Math.min(maxBases(days), Math.floor((days - 1) / 2)) >= cities) return days;
  return 30;
}

/**
 * The first page: one bar (from, dates, who, budget) and six feelings to choose from. That is
 * all Raahgir asks before it shows places; everything else it works out or asks later.
 */
export function Start() {
  useDocumentTitle('');
  const [draft, setDraft] = useState<DraftTrip>(() => {
    const saved = readDraft();
    // A start date in the past is no use; move it to the coming weekend.
    if (saved.startDate < indiaNow().date) return { ...saved, startDate: addDays(indiaNow().date, ((5 - new Date().getDay() + 7) % 7) || 7) };
    return saved;
  });
  const [feels, setFeels] = useState<string[]>(() => feelsOf(readDraft()));
  const [editing, setEditing] = useState<'people' | 'cities' | null>(null);
  const { cities } = useCities();
  const photos = usePhotos(FEELS.map((feel) => feel.photoPlaceId), 1200);

  const update = (patch: Partial<DraftTrip>) => setDraft((current) => ({ ...current, ...patch }));
  useEffect(() => writeDraft(withFeels(draft, feels)), [draft, feels]);

  const toggleFeel = (id: string) => setFeels((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));

  const compose = (event: FormEvent) => {
    event.preventDefault();
    // Cities the family chose, in their order; otherwise Raahgir starts at the gateway from home and picks the rest.
    const chosen = draft.cityIds?.length ? draft.cityIds : undefined;
    const cityId = chosen ? chosen[0]! : gatewayOf(draft.origin);
    const next = withFeels({ ...draft, cityId, cityIds: chosen }, feels);
    writeDraft(next);
    navigate('/plan/places');
  };

  return (
    <div className="c-page c-start">
      <JourneyHeader />
      <section className="c-start__intro">
        <h1>A journey through Rajasthan, composed for your family</h1>
        <p className="c-aside">Real roads and timings. A rest when the elders need one, a rampart for whoever wants it.</p>
      </section>

      <form className="c-bar" onSubmit={compose} aria-label="Your trip">
        <div className="c-bar__fields">
          <label className="c-bar__field">
            <span>From</span>
            <input list="c-origins" value={draft.origin ?? ''} placeholder="Delhi" maxLength={80} onChange={(event) => update({ origin: event.target.value })} autoComplete="address-level2" />
            <datalist id="c-origins">
              {ORIGINS.map((origin) => (
                <option key={origin} value={origin} />
              ))}
            </datalist>
          </label>
          <div className="c-bar__field c-bar__field--to">
            <span id="c-going">Going to</span>
            <button type="button" className="c-bar__people" aria-labelledby="c-going" aria-expanded={editing === 'cities'} onClick={() => setEditing(editing === 'cities' ? null : 'cities')}>
              {draft.cityIds?.length ? nameList(draft.cityIds.map((id) => cityName(cities, id))) : 'Rajasthan'}
            </button>
            {draft.cityIds && draft.cityIds.length > 1 && draft.days < daysFor(draft.cityIds.length) ? (
              <small className="c-bar__warn">
                {draft.cityIds.length} cities need {daysFor(draft.cityIds.length)} days or more.{' '}
                <button type="button" className="c-link" onClick={() => update({ days: Math.min(MAX_DAYS, daysFor(draft.cityIds!.length)) })}>
                  Make it {daysFor(draft.cityIds.length)}
                </button>
              </small>
            ) : (
              <small>{draft.cityIds?.length ? 'In this order' : 'Raahgir picks the cities'}</small>
            )}
            {editing === 'cities' ? <CityPicker cities={cities ?? []} chosen={draft.cityIds ?? []} onChange={(cityIds) => update({ cityIds: cityIds.length ? cityIds : undefined })} onClose={() => setEditing(null)} /> : null}
          </div>
          <label className="c-bar__field">
            <span>Dates</span>
            <div className="c-bar__dates">
              <input type="date" value={draft.startDate} min={indiaNow().date} onChange={(event) => event.target.value && update({ startDate: event.target.value })} aria-label="First day" />
              <select value={draft.days} onChange={(event) => update({ days: Number(event.target.value) })} aria-label="Number of days">
                {Array.from({ length: MAX_DAYS }, (_, index) => index + 1).map((days) => (
                  <option key={days} value={days}>
                    {days} {days === 1 ? 'day' : 'days'}
                  </option>
                ))}
              </select>
            </div>
            <small>{dateRange(draft.startDate, draft.days)}</small>
          </label>
          <div className="c-bar__field c-bar__field--people">
            <span id="c-travelling">Travelling</span>
            <button type="button" className="c-bar__people" aria-labelledby="c-travelling" aria-expanded={editing === 'people'} onClick={() => setEditing(editing === 'people' ? null : 'people')}>
              {nameList(draft.members.map((member) => member.name)) || 'Add travellers'}
            </button>
            {editing === 'people' ? <PeopleEditor members={draft.members} onChange={(members) => update({ members })} onClose={() => setEditing(null)} /> : null}
          </div>
          <label className="c-bar__field">
            <span>Budget</span>
            <select value={draft.budget ?? 'comfortable'} onChange={(event) => update({ budget: event.target.value as DraftTrip['budget'] })}>
              {(Object.keys(BUDGET_TEXT) as Array<keyof typeof BUDGET_TEXT>).map((budget) => (
                <option key={budget} value={budget}>
                  {BUDGET_TEXT[budget].title}
                </option>
              ))}
            </select>
            <small>{BUDGET_TEXT[draft.budget ?? 'comfortable'].hint}</small>
          </label>
          <button type="submit" className="c-bar__go" disabled={draft.members.length === 0}>
            Compose
          </button>
        </div>
      </form>

      <Ornament />

      <section className="c-feels" aria-labelledby="c-feels-title">
        <h2 id="c-feels-title" className="c-feels__title">
          What should it feel like?
        </h2>
        <p className="c-aside c-feels__hint">Choose any. It only sets where the plan begins; every person can still change their own.</p>
        <div className="c-feels__grid">
          {FEELS.map((feel) => {
            const chosen = feels.includes(feel.id);
            return (
              <button key={feel.id} type="button" className={`c-feel${chosen ? ' is-chosen' : ''}`} aria-pressed={chosen} onClick={() => toggleFeel(feel.id)}>
                <Framed photo={photos.get(feel.photoPlaceId)} alt={feel.title} ratio="16 / 10" />
                <span className="c-feel__title">{feel.title}</span>
                <span className="c-feel__caption">{feel.caption}</span>
              </button>
            );
          })}
        </div>
      </section>
      <footer className="c-footnote">
        <PhotoCredits photos={[...photos.values()]} />
      </footer>
    </div>
  );
}

function PeopleEditor({ members, onChange, onClose }: { members: DraftMember[]; onChange: (members: DraftMember[]) => void; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (event: MouseEvent) => {
      if (panel.current && !panel.current.contains(event.target as Node) && !(event.target as HTMLElement).closest('.c-bar__people')) onClose();
    };
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [onClose]);
  const set = (index: number, patch: Partial<DraftMember>) => onChange(members.map((member, at) => (at === index ? { ...member, ...patch } : member)));
  const counts = useMemo(() => members.length, [members]);

  return (
    <div className="c-people" ref={panel} role="dialog" aria-label="Who is travelling">
      <ul>
        {members.map((member, index) => (
          <li key={member.key}>
            <input aria-label="Name" value={member.name} maxLength={40} onChange={(event) => set(index, { name: event.target.value })} />
            <select aria-label={`${member.name}'s age`} value={member.ageBand} onChange={(event) => set(index, { ...newMember(event.target.value as AgeBand, []), key: member.key, name: member.name, feelings: member.feelings, comparisons: member.comparisons, mustSee: member.mustSee })}>
              {(Object.keys(AGE_TEXT) as AgeBand[]).map((age) => (
                <option key={age} value={age}>
                  {AGE_TEXT[age]}
                </option>
              ))}
            </select>
            <label className="c-check">
              <input type="checkbox" checked={member.mobility !== 'full'} onChange={(event) => set(index, { mobility: event.target.checked ? 'limited' : 'full' })} />
              Walks less
            </label>
            <button type="button" className="c-link" onClick={() => onChange(members.filter((_, at) => at !== index))} disabled={counts <= 1} aria-label={`Remove ${member.name}`}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <div className="c-people__add">
        <span>Add</span>
        {(Object.keys(AGE_TEXT) as AgeBand[]).map((age) => (
          <button key={age} type="button" className="c-chip" disabled={members.length >= 12} onClick={() => onChange([...members, newMember(age, members)])}>
            {AGE_TEXT[age]}
          </button>
        ))}
      </div>
      <button type="button" className="c-button c-button--quiet" onClick={onClose}>
        Done
      </button>
    </div>
  );
}

const cityName = (cities: CitySummary[] | null, id: string) => cities?.find((city) => city.id === id)?.name.replace(/ \(.*\)$/, '') ?? id;

/** Where to go: any Rajasthan cities, in the order the family wants them, or let Raahgir choose. */
function CityPicker({ cities, chosen, onChange, onClose }: { cities: CitySummary[]; chosen: string[]; onChange: (cityIds: string[]) => void; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (event: MouseEvent) => {
      if (panel.current && !panel.current.contains(event.target as Node) && !(event.target as HTMLElement).closest('.c-bar__people')) onClose();
    };
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [onClose]);
  const toggle = (id: string) => onChange(chosen.includes(id) ? chosen.filter((entry) => entry !== id) : [...chosen, id]);
  return (
    <div className="c-people c-cities" ref={panel} role="dialog" aria-label="Where to go">
      <p className="c-aside">Choose the cities in the order you want to see them. Leave it empty and Raahgir picks from your must-sees and the classic circuit.</p>
      <div className="c-cities__grid">
        {cities.map((city) => {
          const at = chosen.indexOf(city.id);
          return (
            <button key={city.id} type="button" className={`c-chip${at >= 0 ? ' is-on' : ''}`} aria-pressed={at >= 0} onClick={() => toggle(city.id)}>
              {at >= 0 ? <span className="c-cities__order">{at + 1}</span> : null}
              {city.name}
            </button>
          );
        })}
      </div>
      <div className="c-cities__foot">
        <button type="button" className="c-link" onClick={() => onChange([])} disabled={chosen.length === 0}>
          Let Raahgir choose
        </button>
        <button type="button" className="c-button c-button--quiet" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}
