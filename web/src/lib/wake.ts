import { useEffect, useState } from 'react';

/**
 * Is the server awake? Raahgir's API runs on Render's free tier, which sleeps after 15 minutes
 * without traffic and takes up to a minute to start again. The web app (static, on Vercel) never
 * sleeps, so it asks the server's health check as soon as the page opens, while the family is
 * still reading and typing, and keeps asking until the server answers.
 *
 * One check runs per tab, shared by everything that wants to know. A tab that reached the server
 * in the last five minutes skips the check: the server cannot have gone back to sleep since.
 */

export type WakeState = 'checking' | 'waking' | 'awake' | 'failed';

const HEALTH_URL = '/api/health';
const WARM_KEY = 'raahgir.server.warm-at';
const WARM_TTL_MS = 5 * 60_000;
/** A warm server answers well inside this; only after it does the app say it is waking up. */
export const WAKING_AFTER_MS = 1200;
const ATTEMPT_TIMEOUT_MS = 10_000;
const RETRY_MS = 1500;
const GIVE_UP_MS = 2 * 60_000;

let state: WakeState = recentlyWarm() ? 'awake' : 'checking';
let startedAt = Date.now();
let running: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: WakeState) {
  if (state === next) return;
  state = next;
  for (const listener of listeners) listener();
}

export function recentlyWarm(): boolean {
  try {
    const at = Number(sessionStorage.getItem(WARM_KEY));
    return Boolean(at) && Date.now() - at < WARM_TTL_MS;
  } catch {
    return false;
  }
}

/** Every successful answer from the API counts: the server is evidently awake. */
export function markWarm(): void {
  try {
    sessionStorage.setItem(WARM_KEY, String(Date.now()));
  } catch {
    // Storage blocked: the next page load simply checks again.
  }
  set('awake');
}

/** One health check. Only our own JSON counts, never a proxy's error page. */
async function pingOnce(): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);
  try {
    const response = await fetch(HEALTH_URL, { cache: 'no-store', signal: controller.signal });
    if (!response.ok) return false;
    const body = (await response.json().catch(() => null)) as { status?: string; ok?: boolean } | null;
    return body?.status === 'ok' || body?.ok === true;
  } catch {
    // Timeout, network error, or a 502/503 while the server boots.
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

/** Starts waking the server (once per tab). Safe to call from anywhere, any number of times. */
export function wakeServer(): Promise<void> {
  if (state === 'awake') return Promise.resolve();
  if (running) return running;
  startedAt = Date.now();
  set('checking');
  const showWaking = window.setTimeout(() => state === 'checking' && set('waking'), WAKING_AFTER_MS);
  running = (async () => {
    while (Date.now() - startedAt < GIVE_UP_MS) {
      if (await pingOnce()) {
        window.clearTimeout(showWaking);
        markWarm();
        return;
      }
      if (state === 'checking') set('waking');
      await new Promise((resolve) => window.setTimeout(resolve, RETRY_MS));
    }
    window.clearTimeout(showWaking);
    set('failed');
  })().finally(() => {
    running = null;
  });
  return running;
}

/** The current state, and how long ago the check started (for a progress bar). */
export function useWake(): { state: WakeState; startedAt: number; retry: () => void } {
  const [, setTick] = useState(0);
  useEffect(() => {
    const listener = () => setTick((tick) => tick + 1);
    listeners.add(listener);
    if (state !== 'awake') void wakeServer();
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return {
    state,
    startedAt,
    retry: () => {
      set('checking');
      void wakeServer();
    },
  };
}
