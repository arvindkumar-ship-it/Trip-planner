import { useEffect, useMemo, useRef, useState } from 'react';
import type { CitySummary, MapDayData, PlacePhoto } from '../api';
import { MapView, type MapLine, type MapMarker, type MapSolid } from '../components/MapView';
import { MapFrame } from '../components/MapFrame';
import { legsOfDay } from './Journey';
import { Basis } from './Chrome';
import { clockOf, dayWord, initialsOf, memberInk, minutesOf, nameList } from './lib';
import { useRoads } from './roads';
import { groupAt, lanesOf, splitAt, timelineOf } from './timeline';

const SPEEDS = [
  { label: 'Slow', minutesPerSecond: 4 },
  { label: 'Normal', minutesPerSecond: 12 },
  { label: 'Fast', minutesPerSecond: 40 },
];

/**
 * Visit in 3D: the day replayed on a tilted map with buildings and hills, the family moving
 * along the real roads. When the group splits (Papa and Riya up the ramparts, Dadi and Mummy at
 * the stepwell), each part walks its own way and the lanes below show who is where.
 */
export function Visit({
  day,
  city,
  photos,
  members,
  popularity,
  onOpen,
}: {
  day: MapDayData;
  city: CitySummary | undefined;
  photos: Map<string, PlacePhoto | null>;
  members: Array<{ id: string; name: string }>;
  popularity: (placeId: string) => number;
  onOpen: (id: string) => void;
}) {
  const timeline = useMemo(() => timelineOf(day), [day]);
  const roads = useRoads(day.segments.map((segment) => [segment.from, segment.to]));
  const [t, setT] = useState(timeline.start);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [follow, setFollow] = useState(true);
  const frame = useRef<number | null>(null);
  const last = useRef<number | null>(null);

  useEffect(() => {
    setT(timeline.start);
    setPlaying(false);
  }, [timeline]);

  useEffect(() => {
    if (!playing) return;
    const step = (now: number) => {
      const elapsed = last.current === null ? 0 : (now - last.current) / 1000;
      last.current = now;
      setT((current) => {
        const next = current + elapsed * SPEEDS[speed]!.minutesPerSecond;
        if (next >= timeline.end) {
          setPlaying(false);
          return timeline.end;
        }
        return next;
      });
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
      last.current = null;
    };
  }, [playing, speed, timeline.end]);

  const where = groupAt(day, timeline, roads, t);
  const split = splitAt(where);
  const memberIds = members.map((member) => member.id);
  const lanes = useMemo(() => lanesOf(day, timeline, memberIds), [day, timeline, memberIds.join(',')]);
  const face = (id: string) => {
    const index = members.findIndex((member) => member.id === id);
    const name = members[index]?.name ?? id;
    return { initials: initialsOf(name), color: memberInk(Math.max(0, index)), name };
  };
  const together = members.filter((member) => !split?.memberIds.includes(member.id));

  // Lines: the part of the day already travelled in grey, the rest in ink, a split's walk in brass.
  // Rebuilt only when a leg is finished or a split starts, not on every frame of the replay.
  const doneMask = roads.map((_, index) => {
    const phase = timeline.phases.find((entry) => entry.kind === 'move' && entry.segment === index);
    return phase && t >= phase.to ? '1' : '0';
  }).join('');
  const splitKey = split && where.stop ? `${where.stop.id}:${split.at.lat},${split.at.lng}` : '';
  const legs = useMemo(() => legsOfDay(day), [day]);
  const lines = useMemo((): MapLine[] => {
    const out: MapLine[] = legs.map((leg) => ({
      id: `seg-${leg.index}`,
      coordinates: roads[leg.index]?.coordinates ?? [],
      style: doneMask[leg.index] === '1' ? 'done' : leg.style,
      color: leg.style === 'return' ? undefined : leg.colour,
    }));
    if (split && where.stop) out.push({ id: 'split', coordinates: [[where.stop.lng, where.stop.lat], [split.at.lng, split.at.lat]], style: 'walk' });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roads, legs, doneMask, splitKey]);

  const visits = day.stops.filter((stop) => !stop.rest);
  const markers: MapMarker[] = [
    ...visits.map((stop) => ({ id: `stop-${stop.id}`, kind: 'photo' as const, lat: stop.lat, lng: stop.lng, title: `${stop.name}, ${stop.start}`, photoUrl: photos.get(stop.id)?.url ?? null, size: where.stop?.id === stop.id ? 52 : 40, active: where.stop?.id === stop.id, onClick: () => onOpen(stop.id) })),
    ...(city ? [{ id: 'stay', kind: 'stay' as const, lat: city.defaultBase.lat, lng: city.defaultBase.lng, title: `Hotel: ${city.defaultBase.name}` }] : []),
    { id: 'group', kind: 'group' as const, lat: where.lat, lng: where.lng, title: nameList(together.map((member) => member.name)), people: together.map((member) => face(member.id)) },
    ...(split ? [{ id: 'split-group', kind: 'group' as const, lat: split.at.lat, lng: split.at.lng, title: `${nameList(split.memberIds.map((id) => face(id).name))}: ${split.activity}`, people: split.memberIds.map(face) }] : []),
  ];

  // In 3D each stop stands up as a brass star pillar (taller for famous places), and the family as coloured columns.
  const solids: MapSolid[] = [
    ...visits.map((stop) => ({
      id: `pillar-${stop.id}`,
      shape: 'star' as const,
      lat: stop.lat,
      lng: stop.lng,
      radiusM: where.stop?.id === stop.id ? 34 : 26,
      heightM: 40 + 90 * popularity(stop.id),
      color: where.stop?.id === stop.id ? '#17223B' : '#B9975A',
    })),
    ...together.map((member, index) => {
      const angle = (index / Math.max(1, together.length)) * Math.PI * 2;
      return { id: `col-${member.id}`, shape: 'disc' as const, lat: where.lat + Math.sin(angle) * 0.00016, lng: where.lng + Math.cos(angle) * 0.00018, radiusM: 7, heightM: 26, color: face(member.id).color };
    }),
    ...(split
      ? split.memberIds.map((id, index) => ({ id: `col-${id}`, shape: 'disc' as const, lat: split.at.lat + Math.sin(index * 2.1) * 0.00014, lng: split.at.lng + Math.cos(index * 2.1) * 0.00016, radiusM: 7, heightM: 26, color: face(id).color }))
      : []),
  ];

  const camera = follow && playing ? { lat: where.lat, lng: where.lng, zoom: where.phase?.kind === 'move' && where.phase.drive ? 11 : 15.5, bearing: where.phase?.kind === 'move' ? where.bearing : undefined, pitch: 60, instant: true } : null;
  const frameAll = day.segments.flatMap((segment) => (segment.kind === 'drive' ? [segment.to] : [segment.from, segment.to]));
  const span = Math.max(1, timeline.end - timeline.start);
  const status = where.stop
    ? split
      ? `${nameList(together.map((member) => member.name))} at ${where.stop.name}. ${nameList(split.memberIds.map((id) => face(id).name))}: ${split.activity.toLowerCase()}.`
      : where.stop.rest
        ? 'Resting at the hotel.'
        : `Everyone at ${where.stop.name}.`
    : where.phase?.kind === 'move'
      ? where.phase.drive
        ? `On the highway to ${day.cityName}.`
        : `On the road${day.stops.find((stop) => minutesOf(stop.start) >= t) ? ` to ${day.stops.find((stop) => minutesOf(stop.start) >= t)!.name}` : ' back to the hotel'}.`
      : '';

  return (
    <section className="c-visit" aria-label={`${dayWord(day.dayNumber)} in 3D`}>
      <MapFrame label={`${dayWord(day.dayNumber)} in 3D`} className="c-mapframe--visit">
        {(fullscreen) => (
          <>
            <MapView mode="3d" lines={lines} markers={markers} solids={solids} frame={frameAll} follow={camera} label={`${dayWord(day.dayNumber)} in 3D`} padding={fullscreen ? { top: 120, right: 120, bottom: 120, left: 120 } : { top: 80, right: 80, bottom: 80, left: 80 }} />
            <div className="c-mapframe__label">
              <div className="c-mapframe__title">{clockOf(t)}</div>
              <div className="c-mapframe__sub" aria-live="polite">
                {status}
              </div>
            </div>
            {fullscreen ? (
              <div className="c-mapframe__player">
                <button type="button" className="c-button" onClick={() => (t >= timeline.end ? (setT(timeline.start), setPlaying(true)) : setPlaying(!playing))}>
                  {playing ? 'Pause' : 'Play the day'}
                </button>
                <input type="range" min={timeline.start} max={timeline.end} step={1} value={t} aria-label="Time of day" onChange={(event) => { setPlaying(false); setT(Number(event.target.value)); }} />
              </div>
            ) : null}
          </>
        )}
      </MapFrame>

      <div className="c-replay">
        <div className="c-replay__controls">
          <button type="button" className="c-button" onClick={() => (t >= timeline.end ? (setT(timeline.start), setPlaying(true)) : setPlaying(!playing))}>
            {playing ? 'Pause' : t >= timeline.end ? 'Replay the day' : t > timeline.start ? 'Continue' : 'Replay the day'}
          </button>
          <label className="c-replay__speed">
            <span className="c-aside">Speed</span>
            <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
              {SPEEDS.map((entry, index) => (
                <option key={entry.label} value={index}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
          <label className="c-check">
            <input type="checkbox" checked={follow} onChange={(event) => setFollow(event.target.checked)} />
            Follow the family
          </label>
          <span className="c-replay__note">
            Times are the plan’s estimates
          </span>
        </div>
        <input
          type="range"
          className="c-replay__scrub"
          min={timeline.start}
          max={timeline.end}
          step={1}
          value={t}
          aria-label="Time of day"
          aria-valuetext={clockOf(t)}
          onChange={(event) => {
            setPlaying(false);
            setT(Number(event.target.value));
          }}
        />
        <p className="c-lanes__key" aria-hidden="true">
          <span className="c-lanes__swatch c-lane__block--stop" /> Together at a stop
          <span className="c-lanes__swatch c-lane__block--split" /> Split off
          <span className="c-lanes__swatch c-lane__block--rest" /> Resting
          <span className="c-lanes__swatch c-lanes__swatch--road" /> On the road
        </p>
        <div className="c-lanes" role="table" aria-label="Who is where">
          {members.map((member, index) => (
            <div key={member.id} className="c-lane" role="row">
              <span className="c-lane__name" role="rowheader">
                <span className="c-dot" style={{ background: memberInk(index) }} />
                {member.name}
              </span>
              <span className="c-lane__track" role="cell">
                {(lanes.get(member.id) ?? []).map((block, at) => (
                  <span
                    key={at}
                    className={`c-lane__block c-lane__block--${block.kind}`}
                    style={{ left: `${((block.from - timeline.start) / span) * 100}%`, width: `${Math.max(0.6, ((block.to - block.from) / span) * 100)}%` }}
                    title={`${clockOf(block.from)} to ${clockOf(block.to)}: ${block.label}`}
                  >
                    {block.kind !== 'road' && (block.to - block.from) / span > 0.09 ? block.label : ''}
                  </span>
                ))}
                <span className="c-lane__now" style={{ left: `${((t - timeline.start) / span) * 100}%` }} aria-hidden="true" />
              </span>
            </div>
          ))}
          <div className="c-lane c-lane--axis" aria-hidden="true">
            <span />
            <span className="c-lane__track">
              <span style={{ left: 0 }}>{clockOf(timeline.start)}</span>
              <span style={{ right: 0 }}>{clockOf(timeline.end)}</span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
