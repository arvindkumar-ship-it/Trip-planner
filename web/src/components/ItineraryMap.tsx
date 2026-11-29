import type { ItineraryMapData, LatLng } from '../api';
import { formatMinutes } from '../labels';
import '../styles/itinerary.css';

/**
 * The map: pickup, drop, stay and activity pins, one coloured route per day and the
 * minutes between stops. It is drawn to scale from the catalogue's positions, with no
 * street tiles, so it needs no map provider. Minutes are estimates, never live traffic.
 */

const WIDTH = 640;
const HEIGHT = 440;
const PAD = 52;

/** One colour per day, from the app's own palette. */
export const DAY_COLORS = ['var(--hirmichi)', 'var(--lapis)', 'var(--malachite)', 'var(--gold-deep)', 'var(--lotus)', 'var(--turquoise)', 'var(--indigo)'];
export const dayColor = (dayNumber: number) => DAY_COLORS[(dayNumber - 1) % DAY_COLORS.length]!;

type Project = (point: LatLng) => { x: number; y: number };

/** Fits every point into the frame, keeping distances true (longitude shrinks with latitude). */
export function makeProjection(points: LatLng[]): Project {
  if (points.length === 0) return () => ({ x: WIDTH / 2, y: HEIGHT / 2 });
  const lats = points.map((point) => point.lat);
  const lngs = points.map((point) => point.lng);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const squeeze = Math.cos((midLat * Math.PI) / 180);
  const width = Math.max((Math.max(...lngs) - Math.min(...lngs)) * squeeze, 0.02);
  const height = Math.max(Math.max(...lats) - Math.min(...lats), 0.02);
  const scale = Math.min((WIDTH - 2 * PAD) / width, (HEIGHT - 2 * PAD) / height);
  const left = (WIDTH - width * scale) / 2;
  const top = (HEIGHT - height * scale) / 2;
  return (point) => ({ x: left + (point.lng - Math.min(...lngs)) * squeeze * scale, y: top + (Math.max(...lats) - point.lat) * scale });
}

const ROLE_MARK = { pickup: 'P', drop: 'D', stay: 'S' } as const;

interface Props {
  map: ItineraryMapData;
  /** The day to show in full; the others fade back. */
  selectedDay: number | null;
  onSelectDay: (dayNumber: number | null) => void;
}

export function ItineraryMap({ map, selectedDay, onSelectDay }: Props) {
  // With a day selected the map frames that day, so stops in one city are not squeezed together.
  const focus = map.days.find((day) => day.dayNumber === selectedDay && day.segments.length > 0);
  const everything = [...map.pins, ...map.days.flatMap((day) => day.segments.flatMap((segment) => [segment.from, segment.to]))];
  const project = makeProjection(focus ? focus.segments.flatMap((segment) => [segment.from, segment.to]) : everything);
  const shown = (dayNumber: number) => selectedDay === null || selectedDay === dayNumber;

  return (
    <figure className="itin-map">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Map of the trip: pins for pickup, drop, stays and stops, with a coloured route for each day" preserveAspectRatio="xMidYMid meet">
        <rect className="itin-map__ground" x="0" y="0" width={WIDTH} height={HEIGHT} rx="12" onClick={() => onSelectDay(null)} />

        {map.days.map((day) => (
          <g key={day.dayNumber} className={shown(day.dayNumber) ? 'itin-route' : 'itin-route itin-route--faded'} style={{ color: dayColor(day.dayNumber) }}>
            {day.segments.map((segment, index) => {
              const a = project(segment.from);
              const b = project(segment.to);
              return (
                <line key={index} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={segment.kind === 'drive' ? 'itin-route__line itin-route__line--drive' : 'itin-route__line'} onClick={() => onSelectDay(day.dayNumber)} />
              );
            })}
          </g>
        ))}

        {map.days
          .filter((day) => selectedDay === day.dayNumber)
          .flatMap((day) =>
            day.segments
              .filter((segment) => segment.minutes > 0)
              .map((segment, index) => {
                const a = project(segment.from);
                const b = project(segment.to);
                const label = `${formatMinutes(segment.minutes)}${segment.kind === 'drive' ? ' drive' : ''}`;
                const x = (a.x + b.x) / 2;
                const y = (a.y + b.y) / 2;
                return (
                  <g key={`${day.dayNumber}-${index}`} className="itin-time" transform={`translate(${x} ${y})`}>
                    <rect x={-(label.length * 3.4 + 6)} y="-9" width={label.length * 6.8 + 12} height="18" rx="9" />
                    <text textAnchor="middle" dy="4">
                      {label}
                    </text>
                  </g>
                );
              }),
          )}

        {map.pins.map((pin) => {
          const { x, y } = project(pin);
          const mark = pin.roles.filter((role): role is 'pickup' | 'drop' | 'stay' => role !== 'activity').map((role) => ROLE_MARK[role]);
          const base = mark.length > 0;
          const active = pin.days.length === 0 || (selectedDay !== null && pin.days.includes(selectedDay)) || selectedDay === null;
          const day = pin.days[0] ?? 1;
          const order = selectedDay !== null ? map.days.find((entry) => entry.dayNumber === selectedDay)?.stops.filter((stop) => !stop.rest).findIndex((stop) => stop.id === pin.id) : -1;
          return (
            <g key={pin.id} className={active ? 'itin-pin' : 'itin-pin itin-pin--faded'} transform={`translate(${x} ${y})`}>
              <title>{`${pin.name}${pin.days.length ? ` (day ${pin.days.join(', ')})` : ''}`}</title>
              {base ? (
                <>
                  <rect className="itin-pin__base" x={-12} y={-12} width="24" height="24" rx="6" />
                  <text className="itin-pin__mark" textAnchor="middle" dy="4">
                    {mark.join('·')}
                  </text>
                </>
              ) : (
                <>
                  <circle className="itin-pin__stop" r="10" style={{ fill: dayColor(selectedDay ?? day) }} />
                  <text className="itin-pin__mark itin-pin__mark--light" textAnchor="middle" dy="4">
                    {order !== undefined && order >= 0 ? order + 1 : ''}
                  </text>
                </>
              )}
              {selectedDay !== null && active ? (
                <text className="itin-pin__name" x="15" y="4">
                  {pin.name}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <figcaption className="itin-map__legend">
        <span>
          <b className="itin-key itin-key--base">P</b> pickup <b className="itin-key itin-key--base">D</b> drop <b className="itin-key itin-key--base">S</b> stay <b className="itin-key itin-key--stop" /> stop
        </span>
        <span>Drawn to scale from known positions, without street tiles. Minutes are estimates, not live traffic.</span>
      </figcaption>
    </figure>
  );
}
