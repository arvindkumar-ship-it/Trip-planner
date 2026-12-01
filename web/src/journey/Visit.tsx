import { useEffect, useMemo, useRef, useState } from 'react';
import type { CitySummary, MapDayData, PlacePhoto } from '../api';
import { MapView, type MapLine, type MapMarker } from '../components/MapView';
import { MapFrame } from '../components/MapFrame';
import { legsOfDay } from './Journey';
import { dayWord, duration, initialsOf, memberInk, nameList } from './lib';
import { branchNote, branchOf, splitLabel, splitNote, splitOf } from './splitView';
import { along, useRoads } from './roads';

const SPLIT_END = 3;
/** Seconds to play a subgroup's own route alongside the others'. */
const BRANCH_SECONDS = 30;

/** Straight-line distance in km, close enough for a few hundred metres. */
function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const x = (b.lng - a.lng) * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180)) * 111.32;
  const y = (b.lat - a.lat) * 110.57;
  return Math.hypot(x, y);
}

/**
 * The day in 3D, one drive at a time, as in a driving game: the satellite map tilted, buildings
 * standing, the drive drawn in blue, and a car that drives it with the camera close behind. Back and
 * Next move between drives, as on the Plan map. No raised ground: that is what ran laptop graphics
 * out of memory.
 */
export function Visit({
  day,
  city,
  photos,
  members,
  onOpen,
}: {
  day: MapDayData;
  city: CitySummary | undefined;
  photos: Map<string, PlacePhoto | null>;
  members: Array<{ id: string; name: string }>;
  popularity: (placeId: string) => number;
  onOpen: (id: string) => void;
}) {
  const roads = useRoads(day.segments.map((segment) => [segment.from, segment.to]));
  const startName = city?.defaultBase.name.split(',')[0] ?? 'Hotel';
  const legs = useMemo(() => legsOfDay(day, startName), [day, startName]);
  const [step, setStep] = useState(0);
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  const frame = useRef<number | null>(null);
  // A split at the stop just reached, played from 0 to 3: together, apart on two routes, together again.
  const [walk, setWalk] = useState(0);
  const [walking, setWalking] = useState(false);
  // A subgroup's own route, played from 0 to 1: both groups on their routes at once, then together.
  const [branchT, setBranchT] = useState(0);
  const [branchPlaying, setBranchPlaying] = useState(false);

  useEffect(() => {
    setStep(0);
    setProgress(0);
    setPlaying(false);
    setWalk(0);
    setWalking(false);
    setBranchT(0);
    setBranchPlaying(false);
  }, [day.date]);

  const leg = legs[Math.min(step, Math.max(0, legs.length - 1))];
  const road = leg ? roads[leg.index] : undefined;
  const coordinates = road?.coordinates ?? [];
  // A drive takes 15 to 45 seconds on screen, longer for longer roads.
  const seconds = Math.min(45, Math.max(15, (road?.km ?? (leg?.minutes ?? 10) / 2) * 3));

  useEffect(() => {
    if (!playing) return;
    let last: number | null = null;
    const tick = (now: number) => {
      const elapsed = last === null ? 0 : (now - last) / 1000;
      last = now;
      setProgress((current) => {
        const next = Math.min(1, current + elapsed / seconds);
        if (next >= 1) setPlaying(false);
        return next;
      });
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [playing, seconds]);

  const go = (next: number) => {
    setPlaying(false);
    setProgress(0);
    setWalk(0);
    setWalking(false);
    setBranchT(0);
    setBranchPlaying(false);
    setStep(Math.max(0, Math.min(legs.length - 1, next)));
  };

  useEffect(() => {
    if (!walking) return;
    let last: number | null = null;
    let id = 0;
    const tick = (now: number) => {
      const elapsed = last === null ? 0 : (now - last) / 1000;
      last = now;
      setWalk((current) => {
        const next = Math.min(SPLIT_END, current + elapsed / 5);
        if (next >= SPLIT_END) setWalking(false);
        return next;
      });
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [walking]);

  useEffect(() => {
    if (!branchPlaying) return;
    let last: number | null = null;
    let id = 0;
    const tick = (now: number) => {
      const elapsed = last === null ? 0 : (now - last) / 1000;
      last = now;
      setBranchT((current) => {
        const next = Math.min(1, current + elapsed / BRANCH_SECONDS);
        if (next >= 1) setBranchPlaying(false);
        return next;
      });
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [branchPlaying]);

  // The subgroup's own route: shown on the first drive after they split off.
  const branch = useMemo(() => branchOf(day, legs), [day, legs]);
  const cabRoads = useRoads(branch ? branch.legs.map((cabLeg) => cabLeg) : []);
  const onBranch = Boolean(branch) && step === branch!.firstStep;
  const mainPath: Array<[number, number]> = onBranch ? legs.slice(branch!.firstStep, branch!.lastStep + 1).flatMap((entry) => roads[entry.index]?.coordinates ?? []) : [];
  const cabPath: Array<[number, number]> = onBranch ? cabRoads.flatMap((road) => road.coordinates) : [];
  // Each group moves along its own route; the faster one waits at the meeting stop.
  const mainAt = onBranch && branchT > 0 && branchT < 1 && mainPath.length > 1 ? along(mainPath, Math.min(1, branchT * 1.15)) : null;
  const cabAt = onBranch && branchT > 0 && branchT < 1 && cabPath.length > 1 ? along(cabPath, Math.min(1, branchT * 1.15)) : null;

  const car = coordinates.length > 1 && !onBranch ? along(coordinates, progress) : null;
  const longDrive = leg?.style === 'drive';

  const arrivedHere = progress >= 1;
  const split = arrivedHere ? splitOf(day, leg?.stopId) : null;
  // Where the family parts and meets again: where the car stops at the end of the drive.
  const roadEnd = coordinates.length > 0 ? coordinates[coordinates.length - 1]! : null;
  const meet: [number, number] | null = split && roadEnd
    ? distanceKm({ lat: roadEnd[1], lng: roadEnd[0] }, split.stop) < 0.025
      ? [split.stop.lng - 0.0005, split.stop.lat - 0.0004]
      : roadEnd
    : null;
  const toStop: Array<[number, number]> = split && meet ? [meet, [split.stop.lng, split.stop.lat]] : [];
  const toSide: Array<[number, number]> = split && meet ? [meet, [split.at.lng, split.at.lat]] : [];
  // 0–0.15 together, 0.15–1.15 walking apart, 1.15–1.85 each at their place, 1.85–2.85 walking back, then together.
  const apart = walk > 0.15 && walk < 2.85;
  const out = walk <= 1.15 ? Math.max(0, walk - 0.15) : walk <= 1.85 ? 1 : Math.max(0, 1 - (walk - 1.85));
  const returning = walk > 1.85;
  const others = split && apart ? along(toStop, out) : null;
  const sideGroup = split && apart ? along(toSide, out) : null;
  const lines: MapLine[] = useMemo(
    () => [
      ...legs.map((entry, at): MapLine => ({
        id: `seg-${entry.index}`,
        coordinates: roads[entry.index]?.coordinates ?? [],
        style: at < step ? 'done' : 'route',
        faded: at > step,
      })),
      // Two routes in two colours: blue for those who go round the place, orange for those who split off.
      // On the way back the lines point back to where everyone meets.
      ...(toStop.length > 1 ? [{ id: 'split-others', coordinates: returning ? [...toStop].reverse() : toStop, style: 'route' as const }] : []),
      ...(toSide.length > 1 ? [{ id: 'split-side', coordinates: returning ? [...toSide].reverse() : toSide, style: 'split' as const }] : []),
      // A subgroup's own route: the others' road in blue, the subgroup's cab route in orange.
      ...(mainPath.length > 1 ? [{ id: 'branch-main', coordinates: mainPath, style: 'route' as const }] : []),
      ...(cabPath.length > 1 ? [{ id: 'branch-cab', coordinates: cabPath, style: 'split' as const }] : []),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [legs, roads, step, [...toStop, ...toSide].map((point) => point.join(',')).join(';'), returning, mainPath.length, cabPath.length, cabPath[0]?.join(','), cabPath[cabPath.length - 1]?.join(',')],
  );
  const faceOf = (id: string) => {
    const index = Math.max(0, members.findIndex((member) => member.id === id));
    const name = members[index]?.name ?? id;
    return { initials: initialsOf(name), color: memberInk(index), name };
  };

  const othersIds = split ? members.map((member) => member.id).filter((id) => !split.memberIds.includes(id)) : [];
  const othersNames = othersIds.map((id) => faceOf(id).name);
  const visits = day.stops.filter((stop) => !stop.rest);
  const markers: MapMarker[] = [
    ...visits.map((stop, index) => ({
      id: `stop-${stop.id}`,
      kind: 'photo' as const,
      lat: stop.lat,
      lng: stop.lng,
      title: `${index + 1}. ${stop.name}`,
      photoUrl: photos.get(stop.id)?.url ?? null,
      label: String(index + 1),
      badge: String(index + 1),
      size: leg?.stopId === stop.id ? 50 : 38,
      active: leg?.stopId === stop.id,
      onClick: () => onOpen(stop.id),
    })),
    ...(city ? [{ id: 'stay', kind: 'stay' as const, lat: city.defaultBase.lat, lng: city.defaultBase.lng, title: `Hotel: ${city.defaultBase.name}`, size: 14 }] : []),
    ...(leg && coordinates.length > 1 && !onBranch
      ? [
          { id: 'flag-from', kind: 'from' as const, lng: coordinates[0]![0], lat: coordinates[0]![1], title: `From ${leg.from}`, label: `From: ${leg.from}` },
          { id: 'flag-to', kind: 'to' as const, lng: coordinates[coordinates.length - 1]![0], lat: coordinates[coordinates.length - 1]![1], title: `To ${leg.to}`, label: `To: ${leg.to}` },
        ]
      : []),
    ...(car && !(split && walk > 0) ? [{ id: 'car', kind: 'car' as const, lat: car.lat, lng: car.lng, title: 'The family, on the road', size: 46, rotation: car.bearing }] : []),
    ...(onBranch && branch
      ? [
          { id: 'branch-leave', kind: 'from' as const, lat: branch.leave.lat, lng: branch.leave.lng, title: `Split at ${branch.leave.name}`, label: `Split: ${branch.leave.name}` },
          { id: 'branch-meet', kind: 'to' as const, lat: branch.rejoin.lat, lng: branch.rejoin.lng, title: `Meet at ${branch.rejoin.name}`, label: `Meet: ${branch.rejoin.name}` },
          ...branch.stops.map((own) => ({ id: `branch-own-${own.id}`, kind: 'label' as const, lat: own.lat, lng: own.lng, title: `${nameList(branch.names)}: ${own.name}`, label: `${nameList(branch.names)}: ${own.name}` })),
          ...(mainAt && cabAt
            ? [
                { id: 'branch-others', kind: 'group' as const, lat: mainAt.lat, lng: mainAt.lng, title: 'The others', people: members.filter((member) => !branch.memberIds.includes(member.id)).map((member) => faceOf(member.id)) },
                { id: 'branch-sub', kind: 'group' as const, lat: cabAt.lat, lng: cabAt.lng, title: nameList(branch.names), people: branch.memberIds.map(faceOf) },
              ]
            : branchT >= 1
              ? [{ id: 'branch-all', kind: 'group' as const, lat: branch.rejoin.lat, lng: branch.rejoin.lng, title: 'Everyone together', people: members.map((member) => faceOf(member.id)) }]
              : [{ id: 'branch-start', kind: 'group' as const, lat: branch.leave.lat, lng: branch.leave.lng, title: 'Everyone together', people: members.map((member) => faceOf(member.id)) }]),
        ]
      : []),
    ...(split && meet
      ? [
          { id: 'split-to', kind: 'label' as const, lat: split.at.lat, lng: split.at.lng, title: splitLabel(split), label: splitLabel(split) },
          ...(apart && others && sideGroup
            ? [
                { id: 'split-others', kind: 'group' as const, lat: others.lat, lng: others.lng, title: `${nameList(othersNames)}: ${split.stop.name}`, people: othersIds.map(faceOf) },
                { id: 'split-group', kind: 'group' as const, lat: sideGroup.lat, lng: sideGroup.lng, title: split.names.join(', '), people: split.memberIds.map(faceOf) },
              ]
            : walk > 0
              ? [{ id: 'split-all', kind: 'group' as const, lat: meet[1], lng: meet[0], title: 'Everyone together', people: members.map((member) => faceOf(member.id)) }]
              : []),
        ]
      : []),
  ];

  // Driving: the camera sits low behind the car and turns with the road. Otherwise the whole drive is framed.
  // During a split the camera holds still over both places, close enough to see both routes.
  const splitSpan = split && meet ? Math.max(distanceKm({ lat: meet[1], lng: meet[0] }, split.stop), distanceKm({ lat: meet[1], lng: meet[0] }, split.at), 0.05) : 0;
  const camera = split && meet && walk > 0
    ? {
        lat: (meet[1] + split.stop.lat + split.at.lat) / 3,
        lng: (meet[0] + split.stop.lng + split.at.lng) / 3,
        zoom: Math.min(17.5, Math.max(14, 17.5 - Math.log2(splitSpan / 0.15))),
        pitch: 55,
      }
    : playing && car ? { lat: car.lat, lng: car.lng, zoom: longDrive ? 12.5 : 16.8, bearing: car.bearing, pitch: 62, instant: true } : null;
  const framed = onBranch && mainPath.length + cabPath.length > 1 ? [...mainPath, ...cabPath].map(([lng, lat]) => ({ lng, lat })) : split ? [{ lat: split.stop.lat, lng: split.stop.lng }, split.at] : coordinates.length > 1 ? coordinates.map(([lng, lat]) => ({ lng, lat })) : city ? [city.defaultBase] : [];
  const arrived = progress >= 1;

  return (
    <section className="c-visit" aria-label={`${dayWord(day.dayNumber)} in 3D`}>
      <MapFrame label={`${dayWord(day.dayNumber)} in 3D`} className="c-mapframe--visit">
        {(fullscreen) => (
          <>
            <MapView
              mode="3d"
              terrain={false}
              lines={lines}
              markers={markers}
              frame={framed}
              follow={camera}
              label={`${dayWord(day.dayNumber)} in 3D`}
              padding={fullscreen ? { top: 120, right: 120, bottom: 160, left: 120 } : { top: 90, right: 70, bottom: 130, left: 70 }}
            />
            <div className="c-mapframe__label">
              <div className="c-mapframe__title">{dayWord(day.dayNumber)} in 3D</div>
              <div className="c-mapframe__sub" aria-live="polite">
                {onBranch && branch
                  ? branchT >= 1
                    ? `Everyone meets again at ${branch.rejoin.name}.`
                    : branchT > 0
                      ? `${nameList(branch.names)} by cab, the others by car. They meet at ${branch.rejoin.name}.`
                      : `The family splits after ${branch.leave.name}.`
                  : split && walk > 0
                  ? apart
                    ? returning
                      ? 'Both groups head back to meet.'
                      : `${nameList(split.names)} split off. ${nameList(othersNames)} go round ${split.stop.name}.`
                    : walk >= SPLIT_END
                      ? 'Everyone is together again.'
                      : `Everyone at ${split.stop.name}.`
                  : arrived && leg ? `You have reached ${leg.to}.` : playing ? `Driving to ${leg?.to ?? ''}…` : 'Press Drive to ride this road.'}
              </div>
            </div>
            {leg ? (
              <div className="c-stepbar" role="group" aria-label="The day, drive by drive">
                <button type="button" className="c-stepbar__nav" onClick={() => go(step - 1)} disabled={step === 0} aria-label="Previous drive">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M15 5l-7 7 7 7" />
                  </svg>
                </button>
                <div className="c-stepbar__text">
                  <div className="c-stepbar__count">
                    Drive {step + 1} of {legs.length}
                  </div>
                  {onBranch && branch ? (
                    <>
                      <div className="c-stepbar__what">
                        {branch.leave.name} <span aria-hidden="true">→</span> {branch.rejoin.name}, on two routes
                      </div>
                      <div className="c-stepbar__how">{branchNote(branch)}</div>
                    </>
                  ) : (
                    <>
                      <div className="c-stepbar__what">
                        {leg.from} <span aria-hidden="true">→</span> {leg.to}
                      </div>
                      <div className="c-stepbar__how">{duration(leg.minutes)} by car</div>
                      {split ? <div className="c-stepbar__how">{splitNote(split)}</div> : null}
                    </>
                  )}
                </div>
                {onBranch ? (
                  <button
                    type="button"
                    className="c-stepbar__next"
                    onClick={() => {
                      if (branchPlaying) return setBranchPlaying(false);
                      if (branchT >= 1) setBranchT(0);
                      setBranchPlaying(true);
                    }}
                  >
                    {branchPlaying ? 'Pause' : branchT >= 1 ? 'Play again' : branchT > 0 ? 'Continue' : 'Play both routes'}
                  </button>
                ) : null}
                {split && !playing && !onBranch ? (
                  <button type="button" className="c-stepbar__next" onClick={() => {
                      if (walking) return setWalking(false);
                      if (walk >= SPLIT_END) setWalk(0);
                      setWalking(true);
                    }}>
                    {walking ? 'Pause' : walk >= SPLIT_END ? 'Show again' : walk > 0 ? 'Continue' : 'Show the split'}
                  </button>
                ) : null}
                {onBranch ? null : <button
                  type="button"
                  className="c-stepbar__next"
                  onClick={() => {
                    if (playing) setPlaying(false);
                    else {
                      if (arrived) setProgress(0);
                      setPlaying(true);
                    }
                  }}
                >
                  {playing ? 'Pause' : arrived ? 'Drive again' : progress > 0 ? 'Continue' : 'Drive'}
                </button>}
                <button type="button" className="c-stepbar__nav" onClick={() => go(onBranch && branch ? Math.min(legs.length - 1, branch.lastStep + 1) : step + 1)} disabled={step >= legs.length - 1} aria-label="Next drive">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>
            ) : null}
          </>
        )}
      </MapFrame>
    </section>
  );
}
