import type { CitySummary } from '../api';
import { Button, Field, PageIntro, SectionTitle, Segmented } from '../components/ui';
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

  // Must-see and skipped places belong to one city, so they are cleared when the city changes.
  const changeCity = (cityId: string) => update({ cityId, mustSee: [], exclude: [] });

  const toggle = (list: 'mustSee' | 'exclude', id: string) => {
    const other = list === 'mustSee' ? 'exclude' : 'mustSee';
    const current = draft[list];
    update({
      [list]: current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
      [other]: draft[other].filter((entry) => entry !== id),
    });
  };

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
          description="Optional. Mark a place as a must, or rule it out. Everything else, the planner decides."
        />
        <ul className="place-choices">
          {sights.map((place) => {
            const state = draft.mustSee.includes(place.id) ? 'must' : draft.exclude.includes(place.id) ? 'skip' : 'open';
            return (
              <li key={place.id} className={`place-choice place-choice--${state}`} data-cat={THEME_CATEGORY[place.category]}>
                <div className="place-choice__text">
                  <span className="place-choice__name">{place.name}</span>
                  <span className="meta">
                    {CATEGORY_LABELS[place.category]} · {place.area}
                  </span>
                </div>
                <div className="place-choice__actions">
                  <Button size="sm" variant={state === 'must' ? 'primary' : 'secondary'} aria-pressed={state === 'must'} onClick={() => toggle('mustSee', place.id)}>
                    Must see
                  </Button>
                  <Button size="sm" variant="tertiary" aria-pressed={state === 'skip'} onClick={() => toggle('exclude', place.id)}>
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
