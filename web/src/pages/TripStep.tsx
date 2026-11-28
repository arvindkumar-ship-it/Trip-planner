import { useState } from 'react';
import type { CitySummary } from '../api';
import { Button, Field, PageIntro, SectionTitle, Segmented, memberTint } from '../components/ui';
import type { DraftTrip } from '../draft';
import { CATEGORY_LABELS, THEME_CATEGORY } from '../labels';

interface TripStepProps {
  draft: DraftTrip;
  cities: CitySummary[];
  city: CitySummary;
  onChange: (draft: DraftTrip) => void;
  onNext: () => void;
}

export function TripStep({ draft, cities, city, onChange, onNext }: TripStepProps) {
  const update = (patch: Partial<DraftTrip>) => onChange({ ...draft, ...patch });
  const sights = city.places.filter((place) => place.category !== 'food');

  // Each traveller has their own must-see list; "everyone" is the shared one. Skips are shared.
  const [who, setWho] = useState<string>(draft.members[0]?.key ?? 'everyone');
  const owner = who === 'everyone' ? undefined : draft.members.find((member) => member.key === who) ?? draft.members[0];
  const ownerKey = owner?.key ?? 'everyone';
  const currentList = owner ? owner.mustSee ?? [] : draft.mustSee;

  // Must-see and skipped places belong to one city, so they are cleared when the city changes.
  const changeCity = (cityId: string) =>
    update({ cityId, mustSee: [], exclude: [], members: draft.members.map((member) => ({ ...member, mustSee: [] })) });

  const toggleMust = (id: string) => {
    const next = currentList.includes(id) ? currentList.filter((entry) => entry !== id) : [...currentList, id];
    update({
      ...(owner ? { members: draft.members.map((member) => (member.key === owner.key ? { ...member, mustSee: next } : member)) } : { mustSee: next }),
      exclude: draft.exclude.filter((entry) => entry !== id),
    });
  };

  const toggleSkip = (id: string) => {
    if (draft.exclude.includes(id)) {
      update({ exclude: draft.exclude.filter((entry) => entry !== id) });
      return;
    }
    update({
      exclude: [...draft.exclude, id],
      mustSee: draft.mustSee.filter((entry) => entry !== id),
      members: draft.members.map((member) => ({ ...member, mustSee: (member.mustSee ?? []).filter((entry) => entry !== id) })),
    });
  };

  const wantedBy = (id: string) =>
    draft.mustSee.includes(id) && ownerKey !== 'everyone' ? 'Everyone' : ownerKey === 'everyone' ? draft.members.filter((member) => member.mustSee?.includes(id)).map((member) => member.name).join(', ') : draft.members.filter((member) => member.key !== ownerKey && member.mustSee?.includes(id)).map((member) => member.name).join(', ');

  return (
    <div className="page">
      <PageIntro
        variant="hero"
        eyebrow="Family trip planner"
        title="One plan that works for every person in your family"
        description="Raahgir plans each hour around who is travelling: the grandparent who tires in the heat, the child who needs something fun, the teenager with a camera. When one stop suits only some of you, it splits the group for that hour and brings everyone back together."
      />

      <section className="panel rg-card" aria-labelledby="trip-basics">
        <SectionTitle id="trip-basics" title="When and where" />
        <div className="form-grid">
          <Field label="City">
            {(id) => (
              <select id={id} className="input" value={draft.cityId} onChange={(event) => changeCity(event.target.value)}>
                {cities.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="First day">
            {(id) => (
              <input id={id} className="input" type="date" value={draft.startDate} onChange={(event) => update({ startDate: event.target.value })} />
            )}
          </Field>
          <Segmented
            label="Number of days"
            value={draft.days}
            options={[1, 2, 3, 4].map((days) => ({ value: days, label: String(days) }))}
            onChange={(days) => update({ days })}
          />
          <Field label="Leave base at" hint={`Base: ${city.defaultBase.name}`}>
            {(id) => <input id={id} className="input" type="time" value={draft.dayStart} onChange={(event) => update({ dayStart: event.target.value })} />}
          </Field>
          <Field label="Back by">
            {(id) => <input id={id} className="input" type="time" value={draft.dayEnd} onChange={(event) => update({ dayEnd: event.target.value })} />}
          </Field>
        </div>
      </section>

      <section className="panel rg-band" aria-labelledby="trip-places">
        <SectionTitle
          id="trip-places"
          title="Places you already have in mind"
          description="Optional. Pick a person, then tap the places they really want to see. The plan includes every person's picks. Skip rules a place out for everyone."
        />
        <div className="tabs" role="tablist" aria-label="Whose must-see list">
          {draft.members.map((member, index) => (
            <button key={member.key} type="button" role="tab" aria-selected={member.key === ownerKey} className="tabs__tab" onClick={() => setWho(member.key)}>
              <span className="tabs__dot" style={{ background: memberTint(index).color }} aria-hidden="true" />
              {member.name}
              <span className="tabs__count">{member.mustSee?.length ?? 0}</span>
            </button>
          ))}
          <button type="button" role="tab" aria-selected={ownerKey === 'everyone'} className="tabs__tab" onClick={() => setWho('everyone')}>
            Everyone
            <span className="tabs__count">{draft.mustSee.length}</span>
          </button>
        </div>
        <ul className="place-choices">
          {sights.map((place) => {
            const state = currentList.includes(place.id) ? 'must' : draft.exclude.includes(place.id) ? 'skip' : 'open';
            const others = wantedBy(place.id);
            return (
              <li key={place.id} className={`place-choice place-choice--${state}`} data-cat={THEME_CATEGORY[place.category]}>
                <div className="place-choice__text">
                  <span className="place-choice__name">{place.name}</span>
                  <span className="meta">
                    {CATEGORY_LABELS[place.category]} · {place.area}
                    {others ? ` · Must-see for ${others}` : ''}
                  </span>
                </div>
                <div className="place-choice__actions">
                  <Button size="sm" variant={state === 'must' ? 'primary' : 'secondary'} aria-pressed={state === 'must'} onClick={() => toggleMust(place.id)}>
                    {state === 'must' ? 'Must see  ' : 'Must see'}
                  </Button>
                  <Button size="sm" variant="tertiary" aria-pressed={state === 'skip'} onClick={() => toggleSkip(place.id)}>
                    {state === 'skip' ? 'Skipped' : 'Skip'}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="action-bar">
        <span className="meta">Next: tell us who is travelling.</span>
        <Button variant="primary" onClick={onNext} disabled={!draft.startDate}>
          Continue
        </Button>
      </div>
    </div>
  );
}
