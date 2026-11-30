import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type CitySummary, type ItineraryAlternative, type ItineraryMapData, type MapDayData, type MapStop, type PlaceCard, type PlacePhoto, type ReplanChange, type TrafficEstimate, type Traveller } from '../api';
import type { DraftMember } from '../draft';
import { MapView, type MapLine, type MapMarker } from '../components/MapView';
import { Basis, Framed, Ornament, PhotoCredits } from './Chrome';
import { clockOf, dateRange, dayWord, duration, indiaNow, initialsOf, memberInk, minutesOf, nameList, placeIndex, roman, usePhotos, useWeather, weatherLine, weekdayDate } from './lib';
import { PlaceSheet } from './PlaceDetails';
import { useRoads } from './roads';
import { arrivesByTrain, STATIONS } from './stations';
import { Visit } from './Visit';
import { Live } from './Live';

export interface JourneyData {
  title: string;
  map: ItineraryMapData;
  route: Array<{ cityId: string; nights: number }>;
  travellers: Traveller[];
  /** The full draft members, when the viewer owns the trip (for "suits Dadi" lines). */
  members: DraftMember[];
  origin: string | null;
  /** The saved multi-city plan, for each stop's reasons. */
  plan?: unknown;
  notice: string;
}

type Mode = 'plan' | 'visit' | 'live';

interface PlanItemLike {
  kind: string;
  placeId?: string;
  reasons?: string[];
}
interface PlanDayLike {
  date: string;
  items: PlanItemLike[];
}

/** Each stop's reasons from the saved plan, by date and place. */
function reasonsOf(plan: unknown): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const legs = (plan as { legs?: Array<{ plan?: { days?: PlanDayLike[] } | null; transfer?: { plan?: { days?: PlanDayLike[] } | null } }> } | undefined)?.legs ?? [];
  for (const leg of legs) {
    for (const day of [...(leg.transfer?.plan?.days ?? []), ...(leg.plan?.days ?? [])]) {
      for (const item of day.items) if (item.kind === 'visit' && item.placeId) out.set(`${day.date}:${item.placeId}`, item.reasons ?? []);
    }
  }
  return out;
}

export const dayTitle = (day: MapDayData) => (day.segments.some((segment) => segment.kind === 'drive') ? `To ${day.cityName}` : day.cityName);

/** The day's title: its two most famous stops, in the order they are visited. */
function composedTitle(day: MapDayData, popularity: (id: string) => number): string {
  const visits = day.stops.filter((stop) => !stop.rest);
  const top = new Set([...visits].sort((a, b) => popularity(b.id) - popularity(a.id)).slice(0, 2).map((stop) => stop.id));
  const names = visits.filter((stop) => top.has(stop.id)).map((stop) => stop.name);
  if (names.length === 0) return day.segments.some((segment) => segment.kind === 'drive') ? `The road to ${day.cityName}` : `A quiet day in ${day.cityName}`;
  return visits.length > 2 ? `${names.join(', ')} and ${visits.length - 2} more` : nameList(names);
}

const FATIGUE_LINE = { low: 'Gentle', medium: 'Steady', high: 'A full day' } as const;

export function Journey({
  data,
  cities,
  tripId,
  shareToken,
  canEdit,
  onChanged,
  nav,
}: {
  data: JourneyData;
  cities: CitySummary[];
  tripId?: string;
  shareToken?: string;
  canEdit: boolean;
  onChanged?: () => void;
  /** Links to the trip's other pages (history, share), shown at the right of the header. */
  nav?: ReactNode;
}) {
  const days = data.map.days;
  const today = indiaNow().date;
  const todayIndex = days.findIndex((day) => day.date === today);
  const [dayIndex, setDayIndex] = useState(todayIndex >= 0 ? todayIndex : 0);
  const [mode, setMode] = useState<Mode>('plan');
  const [sheet, setSheet] = useState<string | null>(null);
  const places = useMemo(() => placeIndex(cities), [cities]);
  const day = days[dayIndex] ?? days[0]!;
  const city = cities.find((entry) => entry.id === day.cityId);
  const reasons = useMemo(() => reasonsOf(data.plan), [data.plan]);

  const allStopIds = useMemo(() => [...new Set(days.flatMap((entry) => entry.stops.filter((stop) => !stop.rest).map((stop) => stop.id)))], [days]);
  const photos = usePhotos(allStopIds, 640);

  const firstDate = days[0]?.date ?? today;
  const cityNames = [...new Set(days.map((entry) => entry.cityName))];
  const people = data.travellers.map((traveller) => traveller.name);

  const sheetPlace = sheet ? places.get(sheet) : undefined;
  const sheetWhen = sheet
    ? days
        .flatMap((entry) => entry.stops.filter((stop) => stop.id === sheet).map((stop) => `Day ${roman(entry.dayNumber)}, ${weekdayDate(entry.date)}: ${stop.start} to ${stop.end}`))
        .join('. ')
    : '';

  return (
    <div className="c-journey">
      <header className="c-journey__head">
        <div className="c-journey__title">
          <h1>{nameList(cityNames)}</h1>
          <p className="c-aside">
            for {nameList(people)}, {dateRange(firstDate, days.length)}
          </p>
        </div>
        <nav className="c-modes" aria-label="View">
          {(
            [
              ['plan', 'Plan'],
              ['visit', 'Visit in 3D'],
              ['live', todayIndex >= 0 ? 'Live today' : 'Live'],
            ] as Array<[Mode, string]>
          ).map(([value, text]) => (
            <button key={value} type="button" className={mode === value ? 'is-current' : ''} aria-pressed={mode === value} onClick={() => setMode(value)}>
              {text}
            </button>
          ))}
          {nav}
        </nav>
      </header>

      <div className={`c-journey__grid c-journey__grid--${mode}`}>
        <DayList days={days} current={dayIndex} onPick={setDayIndex} route={data.route} cities={cities} today={today} />

        {mode === 'plan' ? (
          <>
            <DayCard
              day={day}
              city={city}
              places={places}
              photos={photos}
              reasons={reasons}
              members={data.members}
              onOpen={setSheet}
              change={canEdit && tripId ? <ChangeBox tripId={tripId} day={day} days={days} onChanged={onChanged} /> : null}
            />
            <DayMap day={day} city={city} places={places} photos={photos} onOpen={setSheet} origin={data.origin} isFirst={dayIndex === 0} isLast={dayIndex === days.length - 1} />
          </>
        ) : mode === 'visit' ? (
          <Visit day={day} city={city} photos={photos} members={data.map.members} onOpen={setSheet} />
        ) : (
          <Live day={day} isToday={day.date === today} city={city} photos={photos} travellers={data.travellers} tripId={tripId} shareToken={shareToken} canStart={canEdit} onOpen={setSheet} />
        )}
      </div>

      <footer className="c-footnote">
        <p className="c-aside">{data.notice}</p>
        <PhotoCredits photos={[...photos.values()]} />
      </footer>

      {sheetPlace ? (
        <PlaceSheet
          place={sheetPlace}
          photo={photos.get(sheetPlace.id)}
          city={cities.find((entry) => entry.id === sheetPlace.cityId)}
          members={data.members}
          date={days.find((entry) => entry.stops.some((stop) => stop.id === sheetPlace.id))?.date ?? firstDate}
          inPlan={sheetWhen}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </div>
  );
}

function DayList({ days, current, onPick, route, cities, today }: { days: MapDayData[]; current: number; onPick: (index: number) => void; route: JourneyData['route']; cities: CitySummary[]; today: string }) {
  const stays = route
    .map((base) => {
      const city = cities.find((entry) => entry.id === base.cityId);
      return city ? `${base.nights === 1 ? 'One night' : `${['', 'One', 'Two', 'Three', 'Four', 'Five'][base.nights] ?? base.nights} nights`} near ${city.defaultBase.name.split(',')[0]}` : null;
    })
    .filter(Boolean);
  return (
    <nav className="c-days" aria-label="Days">
      {days.map((day, index) => (
        <button key={day.dayNumber} type="button" className={`c-day${index === current ? ' is-current' : ''}`} aria-current={index === current ? 'date' : undefined} onClick={() => onPick(index)}>
          <span className="c-day__numeral">{roman(day.dayNumber)}</span>
          <span className="c-day__text">
            <span className="c-day__city">{dayTitle(day)}</span>
            <span className="c-day__date">
              {weekdayDate(day.date)}
              {day.date === today ? ', today' : ''}
            </span>
          </span>
        </button>
      ))}
      {stays.length > 0 ? (
        <div className="c-days__stay">
          <span className="c-aside">Stay</span>
          <p>{stays.join(', then ')}</p>
        </div>
      ) : null}
    </nav>
  );
}

function DayCard({
  day,
  city,
  places,
  photos,
  reasons,
  members,
  onOpen,
  change,
}: {
  day: MapDayData;
  city: CitySummary | undefined;
  places: ReturnType<typeof placeIndex>;
  photos: ReturnType<typeof usePhotos>;
  reasons: Map<string, string[]>;
  members: DraftMember[];
  onOpen: (placeId: string) => void;
  change: ReactNode;
}) {
  const weather = useWeather(city?.defaultBase ?? null, [day.date], city?.id);
  const roadMinutes = day.segments.reduce((sum, segment) => sum + segment.minutes, 0);
  const fatigue = day.assessment?.fatigue;
  const elder = members.find((member) => member.ageBand === 'senior') ?? members.find((member) => member.mobility !== 'full');
  const fatigueText = fatigue ? (elder ? `${FATIGUE_LINE[fatigue]} for ${elder.name}` : FATIGUE_LINE[fatigue]) : null;
  const drive = day.segments.find((segment) => segment.kind === 'drive');

  return (
    <section className="c-daycard" aria-labelledby="c-day-title">
      <div className="c-daycard__head">
        <p className="c-aside c-daycard__word">{dayWord(day.dayNumber)}</p>
        <h2 id="c-day-title">{composedTitle(day, (id) => places.get(id)?.popularity ?? 0)}</h2>
        <p className="c-daycard__meta">
          {fatigueText ? <span className={`c-fatigue c-fatigue--${fatigue}`}>{fatigueText}</span> : null}
          <span>
            {duration(roadMinutes)} by road <Basis kind="estimated" />
          </span>
          {weather?.[0] ? (
            <span>
              {weatherLine(weather[0])} <Basis kind={weather[0].basis} />
            </span>
          ) : null}
        </p>
      </div>
      <Ornament width={80} />
      <ol className="c-stops">
        {drive ? (
          <li className="c-stop c-stop--drive">
            <span className="c-stop__time">{day.stops[0] ? clockOf(minutesOf(day.stops[0].start) - day.stops[0].travelMinutes - drive.minutes) : '09:00'}</span>
            <span className="c-stop__glyph" aria-hidden="true" />
            <div>
              <div className="c-stop__name">The drive to {day.cityName}</div>
              <div className="c-stop__note">
                About {duration(drive.minutes)} on the road <Basis kind="estimated" />
              </div>
            </div>
          </li>
        ) : null}
        {day.stops.map((stop, index) => (
          <StopRow key={`${stop.id}-${index}`} stop={stop} place={places.get(stop.id)} photo={photos.get(stop.id)} reasons={reasons.get(`${day.date}:${stop.id}`) ?? []} showTravel={index > 0 || !drive} onOpen={onOpen} />
        ))}
      </ol>
      {change}
    </section>
  );
}

function StopRow({ stop, place, photo, reasons, showTravel, onOpen }: { stop: MapStop; place: PlaceCard | undefined; photo: PlacePhoto | null | undefined; reasons: string[]; showTravel: boolean; onOpen: (id: string) => void }) {
  if (stop.rest) {
    return (
      <li className="c-stop c-stop--rest">
        <span className="c-stop__time">{stop.start}</span>
        <span className="c-stop__glyph" aria-hidden="true" />
        <div>
          <div className="c-stop__name">Rest at the hotel</div>
          <div className="c-stop__note">Until {stop.end}, so everyone has energy for the evening.</div>
        </div>
      </li>
    );
  }
  return (
    <li className="c-stop">
      {showTravel && stop.travelMinutes > 0 ? (
        <div className="c-stop__travel">
          {duration(stop.travelMinutes)} by car <Basis kind="typical" />
        </div>
      ) : null}
      <span className="c-stop__time">{stop.start}</span>
      <button type="button" className="c-stop__photo" onClick={() => onOpen(stop.id)} aria-label={`About ${stop.name}`}>
        <Framed photo={photo} alt={stop.name} />
      </button>
      <div>
        <button type="button" className="c-stop__name c-stop__name--link" onClick={() => onOpen(stop.id)}>
          {stop.name}
        </button>
        <div className="c-stop__note">
          {stop.split ? (
            <>
              The others see {stop.name}. {nameList(stop.split.names)}: {stop.split.activity.toLowerCase()}. <span className="c-stop__together">{stop.split.why}</span>
            </>
          ) : (
            reasons[0] ?? `${duration(minutesOf(stop.end) - minutesOf(stop.start))} here, until ${stop.end}`
          )}
        </div>
        {place?.guide?.dontMiss[0] && !stop.split ? <div className="c-stop__hint">Do not miss: {place.guide.dontMiss[0].toLowerCase()}</div> : null}
      </div>
    </li>
  );
}

/** The day on the map: real roads in ink, photo pins in order, the hotel and the pickup. */
export function DayMap({
  day,
  city,
  places,
  photos,
  onOpen,
  origin,
  isFirst,
  isLast,
}: {
  day: MapDayData;
  city: CitySummary | undefined;
  places: ReturnType<typeof placeIndex>;
  photos: ReturnType<typeof usePhotos>;
  onOpen: (id: string) => void;
  origin: string | null;
  isFirst: boolean;
  isLast: boolean;
}) {
  const roads = useRoads(day.segments.map((segment) => [segment.from, segment.to]));
  const km = roads.reduce((sum, road) => sum + road.km, 0);
  const allRoad = roads.length > 0 && roads.every((road) => road.basis === 'road');
  const station = isFirst && city && STATIONS[city.id] && arrivesByTrain(origin, city.name) ? STATIONS[city.id] : null;
  const traffic = useTypicalTraffic(day, city?.id);

  const lines: MapLine[] = roads.map((road, index) => ({ id: `seg-${index}`, coordinates: road.coordinates, style: day.segments[index]?.kind === 'drive' ? 'drive' : 'route' }));
  const visits = day.stops.filter((stop) => !stop.rest);
  const markers: MapMarker[] = [
    ...visits.map((stop, index) => ({
      id: `stop-${stop.id}`,
      kind: 'photo' as const,
      lat: stop.lat,
      lng: stop.lng,
      title: `${index + 1}. ${stop.name}, ${stop.start}`,
      photoUrl: photos.get(stop.id)?.url ?? null,
      label: String(index + 1),
      badge: String(index + 1),
      size: places.get(stop.id) && places.get(stop.id)!.popularity >= 0.8 ? 46 : 38,
      onClick: () => onOpen(stop.id),
    })),
    ...(city ? [{ id: 'stay', kind: 'stay' as const, lat: city.defaultBase.lat, lng: city.defaultBase.lng, title: `Hotel: ${city.defaultBase.name}`, size: 14 }] : []),
    ...(city ? [{ id: 'stay-label', kind: 'label' as const, lat: city.defaultBase.lat, lng: city.defaultBase.lng, title: isLast ? 'Hotel, and the drop home' : 'Hotel', label: isLast ? 'Hotel, then home' : 'Hotel' }] : []),
    ...(station ? [{ id: 'pickup', kind: 'pickup' as const, lat: station.lat, lng: station.lng, title: `Pickup at ${station.name}`, size: 14 }, { id: 'pickup-label', kind: 'label' as const, lat: station.lat, lng: station.lng, title: station.name, label: `Pickup, ${station.name}` }] : []),
  ];
  const frame = [...day.segments.flatMap((segment) => (segment.kind === 'drive' ? [segment.to] : [segment.from, segment.to])), ...(station ? [station] : [])];
  const from = city?.defaultBase.name.split(',')[0] ?? day.cityName;
  const to = visits[visits.length - 1]?.name;

  return (
    <section className="c-mapframe" aria-label={`Map of day ${day.dayNumber}`}>
      <MapView lines={lines} markers={markers} frame={frame.length > 0 ? frame : city ? [city.defaultBase] : []} label={`Day ${day.dayNumber} route`} padding={{ top: 90, right: 60, bottom: 100, left: 60 }} />
      <div className="c-mapframe__label">
        <div className="c-mapframe__title">
          {dayWord(day.dayNumber)}
          {km > 0 ? `, ${Math.round(km)} km` : ''}
        </div>
        <div className="c-mapframe__sub">
          {to ? `${from} to ${to}` : from} {allRoad ? null : <Basis kind="straight" />}
        </div>
      </div>
      {traffic ? (
        <div className="c-mapframe__note">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
          <div>
            {traffic.text} <Basis kind={traffic.basis} />
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** The leg of the day most slowed by traffic at the hour the plan drives it. Typical unless live traffic answers on the day. */
function useTypicalTraffic(day: MapDayData, cityId: string | undefined): { text: string; basis: 'typical' | 'live' } | null {
  const [note, setNote] = useState<{ text: string; basis: 'typical' | 'live' } | null>(null);
  const key = `${day.date}:${day.stops.map((stop) => stop.id).join(',')}`;
  useEffect(() => {
    let live = true;
    setNote(null);
    const legs = day.stops
      .map((stop, index) => ({ stop, index, segment: day.segments.filter((segment) => segment.kind === 'local')[index] }))
      .filter((entry) => !entry.stop.rest && entry.segment && entry.stop.travelMinutes >= 10);
    if (legs.length === 0) return;
    Promise.all(
      legs.map((entry) => {
        const leave = minutesOf(entry.stop.start) - entry.stop.travelMinutes;
        return api
          .traffic(entry.segment!.from, entry.segment!.to, day.date, Math.floor(leave / 60), Math.round(entry.stop.travelMinutes / 1.15), cityId)
          .then((estimate: TrafficEstimate) => ({ entry, estimate, leave }))
          .catch(() => null);
      }),
    ).then((answers) => {
      if (!live) return;
      const worst = answers.filter((answer): answer is NonNullable<typeof answer> => Boolean(answer)).sort((a, b) => b.estimate.delayMinutes - a.estimate.delayMinutes)[0];
      if (!worst) return;
      if (worst.estimate.delayMinutes < 4) setNote({ text: 'Roads are usually clear at the hours this day drives.', basis: worst.estimate.basis });
      else
        setNote({
          text: `The drive to ${worst.entry.stop.name} is usually slow around ${clockOf(worst.leave)}, about ${worst.estimate.delayMinutes} min extra. The plan allows for it.`,
          basis: worst.estimate.basis,
        });
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, cityId]);
  return note;
}

/* ------------------------------------------------------------------------------------------
 * "A change?": replans only when asked, and only after the family approves an alternative
 * ---------------------------------------------------------------------------------------- */

/** Reads a request in plain words, English or Hinglish: "kal late nikal rahe hain, 10 baje", "too packed", "skip Pushkar". */
export function readChange(text: string, day: MapDayData, days: MapDayData[]): ReplanChange | null {
  const said = text.toLowerCase();
  const skip = /skip|nahi|nahin|chhod|drop|remove|without|cancel/.test(said);
  if (skip) {
    const city = days.find((entry) => said.includes(entry.cityName.toLowerCase().split(/[ ,]/)[0]!));
    if (city) return { kind: 'skip-city', cityId: city.cityId };
  }
  if (/late|der|baad|after|later|aaram se|slow start|nikal|start at|nikl/.test(said)) {
    const tomorrow = /kal|tomorrow/.test(said);
    const target = tomorrow ? (days.find((entry) => entry.date > indiaNow().date) ?? day) : day;
    const time = said.match(/(\d{1,2})(?:[:.](\d{2}))?\s*(baje|bje|am|pm|a\.m\.|p\.m\.)?/);
    const first = target.stops[0];
    const planned = first ? minutesOf(first.start) - first.travelMinutes : 8 * 60 + 30;
    let delay = 90;
    if (time) {
      let hours = Number(time[1]);
      if (/pm|p\.m\./.test(time[3] ?? '') && hours < 12) hours += 12;
      if (!time[3] && hours < 7) hours += 12;
      delay = hours * 60 + Number(time[2] ?? 0) - planned;
    }
    return { kind: 'late-start', date: target.date, delayMinutes: Math.max(30, Math.min(360, Math.round(delay / 15) * 15)) };
  }
  if (/pack|tired|thak|aaram|rest|relax|kam|less|too much|bahut|zyada|slow/.test(said)) return { kind: 'too-packed' };
  return null;
}

function ChangeBox({ tripId, day, days, onChanged }: { tripId: string; day: MapDayData; days: MapDayData[]; onChanged?: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<{ proposalId: string; alternatives: ItineraryAlternative[]; asked: string } | null>(null);
  const [unsure, setUnsure] = useState(false);

  const ask = async (change: ReplanChange, asked: string) => {
    setBusy(true);
    setError(null);
    setUnsure(false);
    try {
      const answer = await api.itineraryReplan(tripId, change);
      setProposal({ proposalId: answer.proposalId, alternatives: answer.alternatives, asked });
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    const change = readChange(text, day, days);
    if (!change) {
      setUnsure(true);
      return;
    }
    const asked = change.kind === 'late-start' ? `Start ${duration(change.delayMinutes)} later on ${weekdayDate(change.date)}` : change.kind === 'skip-city' ? `Leave out ${days.find((entry) => entry.cityId === change.cityId)?.cityName}` : 'Make the days lighter';
    void ask(change, asked);
  };

  const approve = async (alternativeId: string) => {
    if (!proposal) return;
    setBusy(true);
    try {
      await api.approveReplan(tripId, proposal.proposalId, alternativeId);
      setProposal(null);
      setText('');
      onChanged?.();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const keep = async () => {
    if (proposal) await api.rejectReplan(tripId, proposal.proposalId).catch(() => undefined);
    setProposal(null);
  };

  return (
    <div className="c-change">
      {proposal ? (
        <div className="c-change__proposal" role="region" aria-label="Ways to change the plan">
          <p className="c-aside">{proposal.asked}. Nothing changes until you choose one.</p>
          <ul>
            {proposal.alternatives.map((alternative) => (
              <li key={alternative.id}>
                <div>
                  <strong>{alternative.title}</strong>
                  <p>{alternative.why}</p>
                  <ul className="c-change__impact">
                    {alternative.impact.lines.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
                <button type="button" className="c-button" disabled={busy} onClick={() => void approve(alternative.id)}>
                  Use this
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="c-link" onClick={() => void keep()}>
            Keep the plan as it is
          </button>
        </div>
      ) : (
        <form
          className="c-change__ask"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <label htmlFor="c-change-input" className="c-aside">
            A change?
          </label>
          <input id="c-change-input" value={text} maxLength={160} placeholder="Kal late nikal rahe hain, 10 baje" onChange={(event) => setText(event.target.value)} />
          <button type="submit" className="c-button" disabled={busy || text.trim().length === 0}>
            {busy ? 'Finding ways…' : 'Adjust'}
          </button>
        </form>
      )}
      {unsure ? (
        <div className="c-change__options">
          <span className="c-aside">Did you mean one of these?</span>
          <button type="button" className="c-chip" onClick={() => void ask({ kind: 'too-packed' }, 'Make the days lighter')}>
            Days are too packed
          </button>
          <button type="button" className="c-chip" onClick={() => void ask({ kind: 'late-start', date: day.date, delayMinutes: 90 }, `Start later on ${weekdayDate(day.date)}`)}>
            Start later on this day
          </button>
          {[...new Map(days.map((entry) => [entry.cityId, entry.cityName])).entries()].slice(1).map(([cityId, cityName]) => (
            <button key={cityId} type="button" className="c-chip" onClick={() => void ask({ kind: 'skip-city', cityId }, `Leave out ${cityName}`)}>
              Leave out {cityName}
            </button>
          ))}
        </div>
      ) : null}
      {error ? <p className="c-error">{error}</p> : null}
    </div>
  );
}

/** Small round faces for travellers, in their own quiet colour. */
export function Faces({ names }: { names: string[] }) {
  return (
    <span className="c-faces">
      {names.map((name, index) => (
        <span key={`${name}-${index}`} className="c-face" style={{ background: memberInk(index) }} title={name}>
          {initialsOf(name)}
        </span>
      ))}
    </span>
  );
}
