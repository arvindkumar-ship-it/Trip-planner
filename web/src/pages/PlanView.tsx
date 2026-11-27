import { useState } from 'react';
import type { Plan, PlanDay, PlanRest, PlanVisit } from '@raahgir/engine';
import type { CitySummary } from '../api';
import { Button, MemberChip, Notice, PageIntro, memberTint } from '../components/ui';
import type { DraftTrip } from '../draft';
import { CATEGORY_LABELS, THEME_CATEGORY, formatDate, formatMinutes } from '../labels';

type PlanState = { status: 'idle' } | { status: 'loading' } | { status: 'ready'; plan: Plan } | { status: 'failed'; message: string };

interface PlanViewProps {
  state: PlanState;
  /** Only member names are read from the draft, so a shared page can pass names alone. */
  draft: Pick<DraftTrip, 'depth'> & { members: Array<{ name: string }> };
  city: Pick<CitySummary, 'name' | 'places'>;
  onEditGroup?: () => void;
  onReplan?: () => void;
  /** Hide the page heading when the plan sits inside another page (saved trip, shared link). */
  embedded?: boolean;
}

/** Engine member ids are "m0", "m1", … in the order the members were sent. */
const indexOfMember = (memberId: string) => Number(memberId.slice(1));

export function PlanView({ state, draft, city, onEditGroup, onReplan, embedded = false }: PlanViewProps) {
  const [dayIndex, setDayIndex] = useState(0);
  const names = draft.members.map((member) => member.name);

  if (state.status === 'loading' || state.status === 'idle') {
    return (
      <div className="page">
        <PageIntro variant="compact" title={`Planning ${city.name}`} description="Trying thousands of day orders, rest breaks and group splits, then replaying each day against random traffic." />
        <div className="rg-card rg-empty loading-panel" role="status">
          <strong>Building your family plan</strong>
          {draft.depth === 'deep' ? 'Deep search usually takes about half a minute.' : 'This usually takes a few seconds.'}
        </div>
      </div>
    );
  }

  if (state.status === 'failed') {
    return (
      <div className="page">
        <PageIntro title="The plan could not be built" />
        <Notice tone="error">{state.message}</Notice>
        <div className="action-bar">
          {onEditGroup ? (
            <Button variant="secondary" onClick={onEditGroup}>
              Edit group
            </Button>
          ) : null}
          {onReplan ? (
            <Button variant="primary" onClick={onReplan}>
              Try again
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  const { plan } = state;
  const day = plan.days[Math.min(dayIndex, plan.days.length - 1)]!;
  const lastDay = plan.days.at(-1)!;

  return (
    <div className="page">
      {embedded ? null : (
        <PageIntro
          variant="compact"
          eyebrow={`${city.name} · ${formatDate(plan.startDate)} to ${formatDate(lastDay.date)}`}
          title="Your family plan"
          description="Each stop says who it is for and why it sits at that hour. Where the group splits, everyone regroups at the exit."
          actions={
            onEditGroup || onReplan ? (
              <>
                {onEditGroup ? (
                  <Button variant="secondary" onClick={onEditGroup}>
                    Edit group
                  </Button>
                ) : null}
                {onReplan ? (
                  <Button variant="primary" onClick={onReplan}>
                    Plan again
                  </Button>
                ) : null}
              </>
            ) : undefined
          }
        />
      )}

      {plan.mustSeeMissing.length > 0 ? (
        <Notice tone="warning">
          Could not fit: {plan.mustSeeMissing.map((id) => city.places.find((place) => place.id === id)?.name ?? id).join(', ')}. Try another day count or remove a must-see.
        </Notice>
      ) : null}

      <section className="fit-summary" aria-labelledby="fit-heading">
        <div className="fit-summary__heading">
          <h2 id="fit-heading">How the plan fits each person</h2>
          <p className="meta">Average experience across their stops, out of 100, after heat, crowds and tiredness.</p>
        </div>
        {plan.members.map((member) => {
          const index = indexOfMember(member.memberId);
          return (
            <div key={member.memberId} className="fit rg-card">
              <div className="fit__top">
                <MemberChip name={member.name} index={index} />
                <span className="fit__value">{member.fit}</span>
              </div>
              <div className="meter" aria-label={`${member.name}: fit ${member.fit} out of 100`}>
                <span className="meter__fill" style={{ width: `${member.fit}%`, background: memberTint(index).color }} />
              </div>
              <p className="meta">Lowest energy {member.lowestEnergyPercent}%</p>
              {member.highlights.length > 0 ? <p className="fit__highlights">{member.highlights.join(', ')}</p> : null}
            </div>
          );
        })}
      </section>

      <div className="tabs tabs--days" role="tablist" aria-label="Days">
        {plan.days.map((entry, index) => (
          <button key={entry.date} type="button" role="tab" aria-selected={index === dayIndex} className="tabs__tab" onClick={() => setDayIndex(index)}>
            Day {index + 1}
            <span className="meta">{formatDate(entry.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
          </button>
        ))}
      </div>

      <DayPlan day={day} names={names} cityName={city.name} />

      <p className="search-note meta">
        Searched {plan.search.iterations.toLocaleString('en-IN')} rounds and {plan.search.dayEvaluations.toLocaleString('en-IN')} day variants,
        then ran {plan.search.simulations.toLocaleString('en-IN')} traffic simulations, in {(plan.search.elapsedMs / 1000).toFixed(1)} s.
      </p>
    </div>
  );
}

function DayPlan({ day, names, cityName }: { day: PlanDay; names: string[]; cityName: string }) {
  const { robustness } = day;
  const onTime = Math.round(robustness.allStopsProbability * 100);

  return (
    <section className="day" aria-label={`${day.weekday} ${day.date}`}>
      <dl className="day__facts">
        <div>
          <dt>Leave</dt>
          <dd>{day.leaveAt}</dd>
        </div>
        <div>
          <dt>Back</dt>
          <dd>
            {day.returnAt} <span className="meta">(9 in 10 days by {robustness.returnP90})</span>
          </dd>
        </div>
        <div>
          <dt>On the road</dt>
          <dd>{formatMinutes(day.travelMinutes)}</dd>
        </div>
        <div>
          <dt>Tickets</dt>
          <dd>₹{day.ticketsInrPerPerson.toLocaleString('en-IN')} per person</dd>
        </div>
      </dl>

      <p className={`robustness rg-band ${onTime >= 80 ? 'rg-band--sage' : 'rg-band--rose'}`}>
        Every stop happens in {onTime}% of {robustness.samples.toLocaleString('en-IN')} simulated days with {cityName} traffic.
        {robustness.fragileStop ? ` The stop most at risk is lost ${Math.round(robustness.fragileStop.lossRate * 100)}% of the time; leave on time.` : ''}
      </p>

      <ol className="timeline rg-route">
        {day.items.map((item, index) => (
          <li key={`${item.start}-${index}`} className="timeline__entry">
            {item.travelMinutes > 0 ? <p className="timeline__travel meta">{formatMinutes(item.travelMinutes)} on the road</p> : null}
            {item.kind === 'rest' ? <RestBlock rest={item} /> : <VisitBlock visit={item} names={names} />}
          </li>
        ))}
        <li className="timeline__entry">
          <p className="timeline__travel meta">Back at base around {day.returnAt}</p>
        </li>
      </ol>
    </section>
  );
}

function VisitBlock({ visit, names }: { visit: PlanVisit; names: string[] }) {
  const leaving = new Set(visit.split?.memberIds ?? []);
  const groupIds = names.map((_, index) => `m${index}`).filter((id) => !leaving.has(id));

  const main = (
    <div className="lane">
      {visit.split ? <Members ids={groupIds} names={names} /> : null}
      <span className="rg-chip block__category" data-cat={THEME_CATEGORY[visit.category]}>
        {CATEGORY_LABELS[visit.category]}
      </span>
      <h3>{visit.name}</h3>
      <p className="meta">
        {visit.area} · {visit.temperatureC}°C · crowd {visit.crowdPercent}%{visit.ticketInr > 0 ? ` · ₹${visit.ticketInr}` : ''}
      </p>
      {visit.reasons.length > 0 ? (
        <ul className="reasons">
          {visit.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      ) : null}
      <Enjoyment scores={visit.scores} ids={groupIds} names={names} />
    </div>
  );

  return (
    <article className={`block rg-card${visit.split ? ' block--split' : ''}`} data-cat={THEME_CATEGORY[visit.category]}>
      <time className="block__time">
        {visit.start}
        <span>{visit.end}</span>
      </time>
      {visit.split ? (
        <div className="lanes">
          {main}
          <div className="lane lane--side rg-band rg-band--lavender">
            <Members ids={visit.split.memberIds} names={names} />
            <h3>{visit.split.activity}</h3>
            <p className="lane__why">{visit.split.why}</p>
            <Enjoyment scores={visit.scores} ids={visit.split.memberIds} names={names} />
          </div>
        </div>
      ) : (
        main
      )}
    </article>
  );
}

function RestBlock({ rest }: { rest: PlanRest }) {
  return (
    <article className="block block--rest rg-card" data-cat="nature">
      <time className="block__time">
        {rest.start}
        <span>{rest.end}</span>
      </time>
      <div className="lane">
        <h3>Rest at base</h3>
        <ul className="reasons">
          {rest.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </div>
    </article>
  );
}

function Members({ ids, names }: { ids: string[]; names: string[] }) {
  return (
    <div className="lane__members">
      {ids.map((id) => (
        <MemberChip key={id} name={names[indexOfMember(id)] ?? id} index={indexOfMember(id)} />
      ))}
    </div>
  );
}

/** Per-person experience for this slot, on the engine's 0–10 scale. */
function Enjoyment({ scores, ids, names }: { scores: Record<string, number>; ids: string[]; names: string[] }) {
  return (
    <dl className="enjoyment" aria-label="How much each person enjoys this">
      {ids.map((id) => {
        const score = Math.max(0, Math.min(10, scores[id] ?? 0));
        return (
          <div key={id} className="enjoyment__row">
            <dt>{names[indexOfMember(id)]}</dt>
            <dd>
              <span className="enjoyment__bar">
                <span style={{ width: `${score * 10}%`, background: memberTint(indexOfMember(id)).color }} />
              </span>
              <span className="enjoyment__value">{score.toFixed(1)}</span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
