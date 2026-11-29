import { useState, type CSSProperties } from 'react';
import { ApiError, api, type ItineraryAlternative, type ItineraryDetail, type ItineraryOption, type ItineraryPreview, type ItineraryProposal, type ItinerarySummary, type MapDayData, type ReplanChange } from '../../api';
import { Badge, ErrorOrUpgrade, Loading, LoadError, formatWhen, useAction, useLoad } from '../../components/kit';
import { ItineraryMap, dayColor } from '../../components/ItineraryMap';
import { Button, Notice } from '../../components/ui';
import { formatDate, formatMinutes } from '../../labels';
import { Link } from '../../router';
import type { DayFlag } from '@raahgir/engine';

/* ==========================================================================================
 * A trip's multi-city route: choose Relaxed, Balanced or Fast, then see it on the map, put a
 * day's stops in your own order, ask for a replan, and go back to an earlier version. Nothing
 * changes until the traveller saves or approves it. Every figure is an estimate.
 * ======================================================================================== */

const inr = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
const TIRED = { low: 'Low', medium: 'Medium', high: 'High' } as const;
const SOURCE = { initial: 'Chosen', replan: 'Replanned', restore: 'Restored', edit: 'Reordered' } as const;
const nights = (count: number) => `${count} night${count === 1 ? '' : 's'}`;

const flagText = (flag: DayFlag) =>
  flag.kind === 'travel'
    ? `About ${formatMinutes(flag.minutes)} on the road is a lot for one day. Moving one far stop to another day would ease it.`
    : `${flag.stops} stops is more than this group usually enjoys in a day. Dropping one would make the day calmer.`;

const failure = (error: unknown) => ({ message: (error as Error).message, code: error instanceof ApiError ? error.code : undefined });

export function ItineraryTab({ tripId, canEdit, canCalendar }: { tripId: string; canEdit: boolean; canCalendar: boolean }) {
  const detail = useLoad<ItineraryDetail | null>(() => api.itinerary(tripId).catch((error: unknown) => (error instanceof ApiError && error.status === 404 ? null : Promise.reject(error))), [tripId]);
  if (detail.state.status === 'loading') return <Loading />;
  if (detail.state.status === 'failed') return <LoadError error={detail.state.error} onRetry={() => void detail.reload()} />;
  if (detail.state.data === null) return <ChooseRoute tripId={tripId} canEdit={canEdit} onChosen={() => void detail.reload()} />;
  return <ItineraryView tripId={tripId} detail={detail.state.data} canEdit={canEdit} canCalendar={canCalendar} reload={() => void detail.reload()} />;
}

/* ------------------------------------------------------------------------------------------
 * Three options to choose from
 * ---------------------------------------------------------------------------------------- */

function ChooseRoute({ tripId, canEdit, onChosen }: { tripId: string; canEdit: boolean; onChosen: () => void }) {
  const [options, setOptions] = useState<{ optionsId: string; options: ItineraryOption[] } | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const choose = useAction();

  const ask = async () => {
    setAsking(true);
    setError(null);
    try {
      setOptions(await api.itineraryOptions(tripId));
    } catch (caught) {
      setError(failure(caught));
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="stack">
      {!options ? (
        <div className="itin-panel">
          <h2>Plan a route across cities</h2>
          <p className="muted">See a Relaxed, a Balanced and a Fast version of this trip side by side, with the time on the road, how tiring each is and a rough budget. Nothing is saved until you choose one.</p>
          {canEdit ? (
            <div className="button-row">
              <Button variant="primary" loading={asking} onClick={() => void ask()}>
                Compare the three options
              </Button>
            </div>
          ) : (
            <Notice tone="info">You can look at this trip, but only planners can make a route for it.</Notice>
          )}
          {asking ? <Notice tone="info">Planning three routes. This can take up to half a minute and uses one plan from this month’s allowance.</Notice> : null}
          <ErrorOrUpgrade error={error?.message ?? null} code={error?.code} />
        </div>
      ) : (
        <>
          <ErrorOrUpgrade error={choose.error} />
          <div className="itin-options">
            {options.options.map((option) => (
              <article key={option.pace} className="itin-option">
                <h3>{option.label}</h3>
                <p>{option.route.map((base) => `${base.cityName} ${nights(base.nights)}`).join(' → ')}</p>
                <p className="itin-facts">
                  <span>{option.activitiesPerDay.toFixed(1)} stops a day</span>
                  <span>{formatMinutes(option.intercityMinutes + option.localTravelMinutes)} on the road</span>
                </p>
                <p>
                  <Badge tone={option.fatigue.level === 'low' ? 'success' : 'warning'}>{TIRED[option.fatigue.level]} tiredness (estimated)</Badge>
                </p>
                <p>
                  {inr(option.budget.lowInr)} to {inr(option.budget.highInr)} <span className="muted">(estimated)</span>
                </p>
                <p className="muted">{option.bestFor}</p>
                <ul>
                  {option.tradeOffs.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                {option.issues.map((issue) => (
                  <Notice key={issue.message} tone="warning">
                    {issue.message}
                  </Notice>
                ))}
                {canEdit ? (
                  <Button variant="primary" disabled={choose.busy} onClick={() => void choose.run(async () => { await api.startItinerary(tripId, options.optionsId, option.pace); onChosen(); })}>
                    Use {option.label}
                  </Button>
                ) : null}
              </article>
            ))}
          </div>
          <p className="meta muted">{options.options[0]?.budget.excludes}</p>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------------------------
 * The itinerary on the map
 * ---------------------------------------------------------------------------------------- */

function Summary({ summary }: { summary: ItinerarySummary }) {
  return (
    <p className="itin-facts">
      <span>{summary.cities.join(' → ')}</span>
      <span>{formatMinutes(summary.travelMinutes)} on the road (estimated)</span>
      <span>{TIRED[summary.fatigue.level]} tiredness (estimated)</span>
      <span>
        {inr(summary.budgetInr.low)} to {inr(summary.budgetInr.high)} (estimated)
      </span>
    </p>
  );
}

function ItineraryView({ tripId, detail, canEdit, canCalendar, reload }: { tripId: string; detail: ItineraryDetail; canEdit: boolean; canCalendar: boolean; reload: () => void }) {
  const [selectedDay, setSelectedDay] = useState<number | null>(1);
  const [preview, setPreview] = useState<{ date: string; data: ItineraryPreview } | null>(null);
  const [drag, setDrag] = useState<{ date: string; index: number } | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [history, setHistory] = useState(false);
  const edit = useAction();
  const map = preview ? preview.data.map : detail.map;

  const reorder = (day: MapDayData, from: number, to: number) => {
    if (from === to || to < 0 || to >= day.stops.length) return;
    const order = day.stops.map((stop) => stop.id);
    order.splice(to, 0, order.splice(from, 1)[0]!);
    void edit.run(async () => setPreview({ date: day.date, data: await api.previewReorder(tripId, day.date, order) }));
  };

  const saveOrder = () => {
    if (!preview) return;
    const day = preview.data.map.days.find((entry) => entry.date === preview.date)!;
    void edit.run(async () => {
      await api.commitReorder(tripId, preview.date, day.stops.map((stop) => stop.id), preview.data.baseVersion);
      setPreview(null);
      reload();
    });
  };

  return (
    <div className="stack">
      <div className="itin-panel">
        <p className="meta muted">
          Version {detail.current.version} · {SOURCE[detail.current.source]} · {detail.current.note}
        </p>
        <Summary summary={detail.current.summary} />
        <div className="trip-tools no-print">
          {canCalendar ? (
            <a className="button button--secondary button--sm" href={`/api/trips/${tripId}/itinerary.ics`} download>
              Add to calendar (.ics)
            </a>
          ) : (
            <Link to="/app/settings/billing" className="button button--tertiary button--sm" title="Part of Yatri and Agency">
              Calendar export: Yatri
            </Link>
          )}
          <Button size="sm" onClick={() => setHistory((open) => !open)}>
            Versions ({detail.versions.length})
          </Button>
          <span className="meta muted">Share links are in the Share tab.</span>
        </div>
      </div>

      {canEdit ? <ReplanPanel tripId={tripId} map={detail.map} onApproved={reload} /> : null}
      {history ? <Versions tripId={tripId} detail={detail} canEdit={canEdit} onRestored={reload} /> : null}
      <ErrorOrUpgrade error={edit.error} />

      {preview ? (
        <div className="itin-panel" role="status">
          <strong>New order for {formatDate(preview.date, { weekday: 'short', day: 'numeric', month: 'short' })}</strong>
          <ul className="itin-impact">
            {preview.data.impact.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <div className="button-row">
            <Button variant="primary" loading={edit.busy} onClick={saveOrder}>
              Save this order
            </Button>
            <Button disabled={edit.busy} onClick={() => setPreview(null)}>
              Keep the current order
            </Button>
          </div>
        </div>
      ) : null}

      <div className="itin-layout">
        <ItineraryMap map={map} selectedDay={selectedDay} onSelectDay={setSelectedDay} />
        <div className="itin-days">
          {map.days.map((day) => {
            const selected = selectedDay === day.dayNumber;
            const movable = canEdit && day.editable && (!preview || preview.date === day.date);
            const drive = day.segments.find((segment) => segment.kind === 'drive');
            return (
              <section key={day.dayNumber} className={`itin-day${selected ? ' itin-day--selected' : ''}`} style={{ '--day': dayColor(day.dayNumber) } as CSSProperties}>
                <button type="button" className="itin-day__head" aria-pressed={selected} onClick={() => setSelectedDay(selected ? null : day.dayNumber)}>
                  <span>
                    Day {day.dayNumber} · {formatDate(day.date, { weekday: 'short', day: 'numeric', month: 'short' })}
                  </span>
                  <span className="meta muted">{day.cityName}</span>
                </button>
                {drive ? <p className="meta">Drive to {day.cityName}: about {formatMinutes(drive.minutes)} (estimated)</p> : null}
                {day.assessment ? (
                  <p>
                    <Badge tone={day.assessment.fatigue === 'low' ? 'success' : 'warning'}>{TIRED[day.assessment.fatigue]} tiredness (estimated)</Badge>
                  </p>
                ) : null}
                {day.assessment?.flags.map((flag) => (
                  <Notice key={flag.kind} tone="warning">
                    {flagText(flag)}
                  </Notice>
                ))}
                <ol className="itin-stops">
                  {day.stops.map((stop, index) => (
                    <li
                      key={`${stop.id}-${index}`}
                      className={`itin-stop${drag?.date === day.date && over === index ? ' itin-stop--over' : ''}`}
                      draggable={movable && !edit.busy}
                      onDragStart={() => setDrag({ date: day.date, index })}
                      onDragOver={(event) => {
                        if (drag?.date !== day.date) return;
                        event.preventDefault();
                        setOver(index);
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        if (drag?.date === day.date) reorder(day, drag.index, index);
                        setDrag(null);
                        setOver(null);
                      }}
                      onDragEnd={() => {
                        setDrag(null);
                        setOver(null);
                      }}
                    >
                      <span className="itin-stop__time">{stop.start}</span>
                      <span className="itin-stop__name">{stop.rest ? 'Rest at base' : stop.name}</span>
                      {stop.travelMinutes > 0 ? <span className="itin-stop__time">{formatMinutes(stop.travelMinutes)} drive</span> : null}
                      {movable ? (
                        <span className="itin-stop__move">
                          <Button size="sm" variant="tertiary" aria-label={`Move ${stop.name} earlier`} disabled={index === 0 || edit.busy} onClick={() => reorder(day, index, index - 1)}>
                            ↑
                          </Button>
                          <Button size="sm" variant="tertiary" aria-label={`Move ${stop.name} later`} disabled={index === day.stops.length - 1 || edit.busy} onClick={() => reorder(day, index, index + 1)}>
                            ↓
                          </Button>
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ol>
                {day.stops.length === 0 ? <p className="meta muted">A day on the road, with no stops planned.</p> : null}
              </section>
            );
          })}
        </div>
      </div>
      <p className="meta muted">{detail.notice}</p>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------
 * Replan, only when asked, and only with approval
 * ---------------------------------------------------------------------------------------- */

function ReplanPanel({ tripId, map, onApproved }: { tripId: string; map: ItineraryDetail['map']; onApproved: () => void }) {
  const driveDays = map.days.filter((day) => day.segments.some((segment) => segment.kind === 'drive'));
  const cities = [...new Map(map.days.map((day) => [day.cityId, day.cityName])).entries()];
  const [form, setForm] = useState<'late-start' | 'skip-city' | null>(null);
  const [date, setDate] = useState(driveDays[0]?.date ?? '');
  const [delay, setDelay] = useState(120);
  const [cityId, setCityId] = useState(cities[1]?.[0] ?? '');
  const [proposal, setProposal] = useState<ItineraryProposal | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const answer = useAction();

  const ask = async (change: ReplanChange) => {
    setAsking(true);
    setError(null);
    try {
      setProposal(await api.itineraryReplan(tripId, change));
      setForm(null);
    } catch (caught) {
      setError(failure(caught));
    } finally {
      setAsking(false);
    }
  };

  const approve = (alternative: ItineraryAlternative) =>
    void answer.run(async () => {
      await api.approveReplan(tripId, proposal!.proposalId, alternative.id);
      setProposal(null);
      onApproved();
    });

  const turnDown = () =>
    void answer.run(async () => {
      await api.rejectReplan(tripId, proposal!.proposalId);
      setProposal(null);
    });

  return (
    <div className="itin-panel">
      <strong>Want something different?</strong>
      <p className="muted">Ask for a change and you will see two or three options with what each does. Nothing changes until you approve one.</p>
      <div className="button-row">
        <Button disabled={asking || proposal !== null} onClick={() => void ask({ kind: 'too-packed' })}>
          This is too packed
        </Button>
        <Button disabled={asking || proposal !== null || driveDays.length === 0} onClick={() => setForm(form === 'late-start' ? null : 'late-start')}>
          We start late
        </Button>
        <Button disabled={asking || proposal !== null || cities.length < 2} onClick={() => setForm(form === 'skip-city' ? null : 'skip-city')}>
          Skip a city
        </Button>
      </div>

      {form === 'late-start' ? (
        <div className="button-row">
          <select className="input" aria-label="Day of the drive" value={date} onChange={(event) => setDate(event.target.value)}>
            {driveDays.map((day) => (
              <option key={day.date} value={day.date}>
                {formatDate(day.date, { weekday: 'short', day: 'numeric', month: 'short' })}: drive to {day.cityName}
              </option>
            ))}
          </select>
          <select className="input" aria-label="How much later" value={delay} onChange={(event) => setDelay(Number(event.target.value))}>
            {[60, 120, 180, 240].map((minutes) => (
              <option key={minutes} value={minutes}>
                {formatMinutes(minutes)} later
              </option>
            ))}
          </select>
          <Button variant="primary" loading={asking} onClick={() => void ask({ kind: 'late-start', date, delayMinutes: delay })}>
            Show options
          </Button>
        </div>
      ) : null}
      {form === 'skip-city' ? (
        <div className="button-row">
          <select className="input" aria-label="City to skip" value={cityId} onChange={(event) => setCityId(event.target.value)}>
            {cities.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <Button variant="primary" loading={asking} onClick={() => void ask({ kind: 'skip-city', cityId })}>
            Show options
          </Button>
        </div>
      ) : null}

      {asking ? <Notice tone="info">Working out the options. This can take up to 20 seconds and uses one plan from this month’s allowance.</Notice> : null}
      <ErrorOrUpgrade error={error?.message ?? answer.error} code={error?.code} />

      {proposal ? (
        <div className="itin-options">
          {proposal.alternatives.map((alternative) => (
            <article key={alternative.id} className="itin-option">
              <h3>{alternative.title}</h3>
              <p className="muted">{alternative.why}</p>
              <ul className="itin-impact">
                {alternative.impact.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <Button variant="primary" disabled={answer.busy} onClick={() => approve(alternative)}>
                Approve this one
              </Button>
            </article>
          ))}
          <div>
            <Button disabled={answer.busy} onClick={turnDown}>
              Keep the trip as it is
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------------------------------
 * Version history
 * ---------------------------------------------------------------------------------------- */

function Versions({ tripId, detail, canEdit, onRestored }: { tripId: string; detail: ItineraryDetail; canEdit: boolean; onRestored: () => void }) {
  const restore = useAction();
  return (
    <div className="itin-panel">
      <strong>Versions</strong>
      <ErrorOrUpgrade error={restore.error} />
      <ul className="itin-impact">
        {detail.versions.map((entry) => (
          <li key={entry.version}>
            Version {entry.version} · {SOURCE[entry.source as keyof typeof SOURCE] ?? entry.source} · {entry.note} · {entry.createdBy}, {formatWhen(entry.createdAt)}
            {canEdit && entry.version !== detail.latestVersion ? (
              <>
                {' '}
                <Button size="sm" variant="tertiary" disabled={restore.busy} onClick={() => void restore.run(async () => { await api.restoreItinerary(tripId, entry.version); onRestored(); })}>
                  Bring this back
                </Button>
              </>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
