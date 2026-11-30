import type { ServerResponse } from 'node:http';
import { HttpError, securityHeaders } from '../http';

/**
 * Live trip day: where each member of the family is, shared while the trip's owner has
 * turned live sharing on. Positions are kept in memory only, never written to disk, and
 * are forgotten ten minutes after a phone stops reporting or when sharing ends (at the
 * latest, midnight in India). Anyone holding the trip's share link can join, so a
 * grandparent's phone needs no account; only the owner can turn sharing on or off.
 *
 * Updates reach the app as server-sent events. Behind a proxy that buffers them, the app
 * falls back to asking every few seconds (GET .../live).
 */

export interface Position {
  /** The traveller's key in the trip draft (or "guest-…" for an unnamed phone). */
  memberKey: string;
  name: string;
  lat: number;
  lng: number;
  /** Metres, as the phone reports it. */
  accuracy: number;
  heading: number | null;
  /** Metres per second. */
  speed: number | null;
  at: string;
}

interface Session {
  until: number;
  startedBy: string;
  positions: Map<string, Position & { seen: number }>;
  listeners: Set<ServerResponse>;
}

const STALE_MS = 10 * 60_000;
const HEARTBEAT_MS = 25_000;
const MAX_LISTENERS = 30;
const MAX_MEMBERS = 16;
const sessions = new Map<string, Session>();

const endOfDayInIndia = (): number => {
  const ist = new Date(Date.now() + 5.5 * 3_600_000);
  ist.setUTCHours(23, 59, 59, 0);
  return ist.getTime() - 5.5 * 3_600_000;
};

function active(tripId: string): Session | undefined {
  const session = sessions.get(tripId);
  if (!session) return undefined;
  if (session.until <= Date.now()) {
    stop(tripId);
    return undefined;
  }
  const now = Date.now();
  for (const [key, position] of session.positions) if (now - position.seen > STALE_MS) session.positions.delete(key);
  return session;
}

export function status(tripId: string) {
  const session = active(tripId);
  return {
    live: Boolean(session),
    until: session ? new Date(session.until).toISOString() : null,
    positions: session ? [...session.positions.values()].map(({ seen: _seen, ...position }) => position) : [],
  };
}

export function start(tripId: string, userId: string) {
  const existing = active(tripId);
  if (existing) existing.until = endOfDayInIndia();
  else sessions.set(tripId, { until: endOfDayInIndia(), startedBy: userId, positions: new Map(), listeners: new Set() });
  broadcast(tripId);
  return status(tripId);
}

export function stop(tripId: string) {
  const session = sessions.get(tripId);
  if (!session) return status(tripId);
  sessions.delete(tripId);
  for (const listener of session.listeners) {
    listener.write(`event: ended\ndata: {}\n\n`);
    listener.end();
  }
  return { live: false, until: null, positions: [] };
}

export function report(tripId: string, input: Omit<Position, 'at'>) {
  const session = active(tripId);
  if (!session) throw new HttpError(409, 'Live sharing is off for this trip. Ask the trip’s owner to turn it on.', 'live_off');
  if (!session.positions.has(input.memberKey) && session.positions.size >= MAX_MEMBERS) throw new HttpError(429, 'This trip already has the most phones sharing at once.');
  const now = Date.now();
  session.positions.set(input.memberKey, { ...input, at: new Date(now).toISOString(), seen: now });
  broadcast(tripId);
  return { ok: true };
}

export function leave(tripId: string, memberKey: string) {
  const session = active(tripId);
  if (session?.positions.delete(memberKey)) broadcast(tripId);
  return { ok: true };
}

function broadcast(tripId: string) {
  const session = sessions.get(tripId);
  if (!session) return;
  const payload = `event: positions\ndata: ${JSON.stringify(status(tripId))}\n\n`;
  for (const listener of session.listeners) listener.write(payload);
}

/** Holds `res` open as an event stream of this trip's positions. */
export function stream(tripId: string, res: ServerResponse): void {
  const session = active(tripId);
  res.writeHead(200, {
    ...securityHeaders(),
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    Connection: 'keep-alive',
    // nginx and Render: do not buffer the stream.
    'X-Accel-Buffering': 'no',
  });
  res.write(`retry: 5000\nevent: positions\ndata: ${JSON.stringify(status(tripId))}\n\n`);
  if (!session) {
    res.write(`event: ended\ndata: {}\n\n`);
    res.end();
    return;
  }
  if (session.listeners.size >= MAX_LISTENERS) {
    res.end();
    return;
  }
  session.listeners.add(res);
  const heartbeat = setInterval(() => res.write(`: still here\n\n`), HEARTBEAT_MS);
  heartbeat.unref();
  res.on('close', () => {
    clearInterval(heartbeat);
    session.listeners.delete(res);
  });
}

/** For tests. */
export function resetLive() {
  for (const tripId of [...sessions.keys()]) stop(tripId);
}
