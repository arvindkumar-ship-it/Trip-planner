import { useState } from 'react';
import type { DayAssessment, DayFlag, FatigueLevel, Plan, PlanDay, PlanRest, PlanVisit } from '@raahgir/engine';
import type { CitySummary } from '../api';
import { Button, MemberChip, Notice, PageIntro, memberTint } from '../components/ui';
import type { DraftTrip } from '../draft';
import { CATEGORY_LABELS, THEME_CATEGORY, formatDate, formatMinutes } from '../labels';

type PlanState = { status: 'idle' } | { status: 'loading' } | { status: 'ready'; plan: Plan } | { status: 'failed'; message: string };

interface PlanViewProps {
  state: PlanState;
  /** Only member names are read from the draft, so a shared page can pass names alone. */
  draft: Pick<DraftTrip, 'depth'> & { mustSee?: string[]; members: Array<{ name: string; mustSee?: string[] }> };
  city: Pick<CitySummary, 'name' | 'places'>;
  onEditGroup?: () => void;
  onReplan?: () => void;
  /** Hide the page heading when the plan sits inside another page (saved trip, shared link). */
  embedded?: boolean;
}

/** Engine member ids are "m0", "m1", … in the order the members were sent. */
const indexOfMember = (memberId: string) => Number(memberId.slice(1));

/** Plain words for the engine's numbers: the numbers stay in the data, people see what they mean. */
const fitLabel = (fit: number) => (fit >= 40 ? 'Great fit' : fit >= 30 ? 'Good fit' : fit >= 20 ? 'Fair fit' : 'Tough fit');
const energyLabel = (percent: number) => (percent >= 60 ? 'Stays fresh all day' : percent >= 35 ? 'Gets a little tired' : 'Runs low on energy');
const enjoyLabel = (score: number) => (score >= 6.5 ? 'Will love it' : score >= 4.5 ? 'Good fit' : score >= 2.5 ? 'Okay' : 'Just along');
const crowdLabel = (percent: number) => (percent < 30 ? 'Quiet' : percent < 60 ? 'Moderately busy' : 'Busy');

/** How heavy the day is, in words. The level is an estimate from the engine's own numbers, so it is called one. */
const FATIGUE_TEXT: Record<FatigueLevel, { band: string; text: string }> = {
  low: { band: 'sage', text: 'Estimated effort: an easy day for this group.' },
  medium: { band: 'lavender', text: 'Estimated effort: a full day. Expect everyone to be ready for rest by evening.' },
  high: { band: 'rose', text: 'Estimated effort: a heavy day for this group. A rest break or one stop fewer would help.' },
};
const flagText = (flag: DayFlag) =>
  flag.kind === 'travel'
    ? `About ${formatMinutes(flag.minutes)} on the road is a lot for one day. Moving one far stop to another day would ease it.`
    : `${flag.stops} stops is more than this group usually enjoys in a day. Dropping one would make the day calmer.`;

export function PlanView({ state, draft, city, onEditGroup, onReplan, embedded = false }: PlanViewProps) {
  const [dayIndex, setDayIndex] = useState(0);
  const names = draft.members.map((member) => member.name);
  // Who asked for which place, so a stop can say "Grandparent's pick".
  const pickedBy = (placeId: string) =>
    draft.mustSee?.includes(placeId) ? ['Everyone'] : draft.members.filter((member) => member.mustSee?.includes(placeId)).map((member) => member.name);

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
          <p className="meta">How well the plan suits each person, after heat, crowds and tiredness.</p>
        </div>
        {plan.members.map((member) => {
          const index = indexOfMember(member.memberId);
          return (
            <div key={member.memberId} className="fit rg-card">
              <div className="fit__top" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <span className="member-chip" style={{ ...memberTint(index), fontSize: 16, minHeight: 30, padding: '0 14px' }}>{member.name}</span>
                <span className="fit__value" style={{ fontSize: 13.5, fontWeight: 600, lineHeight: 1.2, whiteSpace: 'nowrap', marginLeft: 'auto' }}>{fitLabel(member.fit)}</span>
              </div>
              <div className="meter" aria-label={`${member.name}: ${fitLabel(member.fit)}`}>
                <span className="meter__fill" style={{ width: `${member.fit}%`, background: memberTint(index).color }} />
              </div>
              <p className="meta">{energyLabel(member.lowestEnergyPercent)}</p>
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

      <DayPlan day={day} assessment={plan.assessment?.days[Math.min(dayIndex, plan.days.length - 1)]} names={names} cityName={city.name} pickedBy={pickedBy} placeName={(id) => city.places.find((place) => place.id === id)?.name ?? 'one stop'} />

      <p className="search-note meta">
        Searched {plan.search.iterations.toLocaleString('en-IN')} rounds and {plan.search.dayEvaluations.toLocaleString('en-IN')} day variants,
        then ran {plan.search.simulations.toLocaleString('en-IN')} traffic simulations, in {(plan.search.elapsedMs / 1000).toFixed(1)} s.
      </p>
    </div>
  );
}

function DayPlan({
  day,
  assessment,
  names,
  cityName,
  pickedBy,
  placeName,
}: {
  day: PlanDay;
  /** Absent on plans saved before the day assessment existed. */
  assessment?: DayAssessment;
  names: string[];
  cityName: string;
  pickedBy: (placeId: string) => string[];
  placeName: (id: string) => string;
}) {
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
        {onTime >= 90 ? `Safe plan: it holds up even on slow ${cityName} traffic days.` : onTime >= 80 ? `Mostly safe: only a very slow ${cityName} traffic day could cost a stop.` : `Tight day: slow ${cityName} traffic can cost a stop, so leave on time.`}
        {robustness.fragileStop && onTime < 90 ? ` Most at risk: ${placeName(robustness.fragileStop.placeId)}.` : ''}
      </p>

      {assessment ? (
        <>
          <p className={`robustness rg-band rg-band--${FATIGUE_TEXT[assessment.fatigue].band}`}>{FATIGUE_TEXT[assessment.fatigue].text}</p>
          {assessment.flags.map((flag) => (
            <Notice key={flag.kind} tone="warning">
              {flagText(flag)}
            </Notice>
          ))}
        </>
      ) : null}

      <ol className="timeline rg-route">
        {day.items.map((item, index) => (
          <li key={`${item.start}-${index}`} className="timeline__entry">
            {item.travelMinutes > 0 ? <p className="timeline__travel meta">{formatMinutes(item.travelMinutes)} on the road</p> : null}
            {item.kind === 'rest' ? <RestBlock rest={item} /> : <VisitBlock visit={item} names={names} pickedBy={pickedBy(item.placeId)} />}
          </li>
        ))}
        <li className="timeline__entry">
          <p className="timeline__travel meta">Back at base around {day.returnAt}</p>
        </li>
      </ol>
    </section>
  );
}

function VisitBlock({ visit, names, pickedBy }: { visit: PlanVisit; names: string[]; pickedBy: string[] }) {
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
        {visit.area} · {visit.temperatureC}°C · {crowdLabel(visit.crowdPercent)}{visit.ticketInr > 0 ? ` · ₹${visit.ticketInr}` : ''}
      </p>
      {pickedBy.length > 0 ? <p className="meta"> Must-see for {pickedBy.join(', ')}</p> : null}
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

/** Per-person experience for this slot: the bar shows it, a plain label says it. */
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
              <span className="enjoyment__value">{enjoyLabel(score)}</span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
