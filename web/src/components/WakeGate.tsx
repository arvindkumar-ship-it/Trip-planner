import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useWake } from '../lib/wake';

/**
 * While the server wakes up (up to a minute on Render's free tier, and only for the first visitor
 * after a quiet spell), the page says so honestly, shows how far along it is, and gives the
 * family something to do: catch the brass stars, each of which turns over a fact about Rajasthan.
 *
 * A warm server answers in well under a second and this never shows. When the server wakes while
 * someone is playing, the game is not yanked away: "Raahgir is ready" counts down a few seconds,
 * or "Continue" goes in at once.
 */

const EXPECTED_MS = 60_000;
const AUTO_CONTINUE_S = 5;

const STAGES: Array<[number, string]> = [
  [0, 'Waking the server'],
  [8_000, 'Starting it up'],
  [22_000, 'Loading the cities and places'],
  [40_000, 'Almost there'],
  [65_000, 'Taking a little longer than usual. It is still coming'],
];

/** Things that are true about Rajasthan, one turned over for each star caught. */
const FACTS = [
  'Kumbhalgarh’s outer wall runs for about 36 kilometres over the Aravalli hills.',
  'Six hill forts of Rajasthan, Amber and Jaisalmer among them, are together a UNESCO World Heritage Site.',
  'Jaisalmer Fort is a living fort: families still live inside its golden walls.',
  'Jantar Mantar in Jaipur has one of the largest stone sundials in the world.',
  'Mehrangarh was founded in 1459 by Rao Jodha, on a cliff above Jodhpur.',
  'Pushkar’s Brahma Temple is one of very few temples anywhere to Lord Brahma.',
  'Chand Baori at Abhaneri drops about thirteen storeys in a pattern of steps.',
  'Keoladeo National Park in Bharatpur is a UNESCO site, winter home to hundreds of bird species.',
  'Hawa Mahal, built in 1799, let the royal women watch the street unseen.',
  'Udaipur’s City Palace was built over nearly four centuries by the rulers of Mewar.',
];

const stageText = (elapsed: number) => STAGES.reduce((text, [at, words]) => (elapsed >= at ? words : text), STAGES[0]![1]);
/** Quick at first, then slower; it reaches about 90% at a minute and never 100% before the server answers. */
const progress = (elapsed: number) => Math.min(95, 95 * (1 - Math.exp(-elapsed / (EXPECTED_MS / 3))));

export function WakeGate({ children }: { children: ReactNode }) {
  const { state, startedAt, retry } = useWake();
  // Whether the gate was ever shown in this visit: only then does "ready" pause before going in.
  const [shown, setShown] = useState(state === 'waking');
  const [entered, setEntered] = useState(state === 'awake');
  const [elapsed, setElapsed] = useState(Date.now() - startedAt);

  useEffect(() => {
    if (state === 'waking') setShown(true);
    if (state === 'awake' && !shown) setEntered(true);
  }, [state, shown]);

  useEffect(() => {
    if (state !== 'waking') return;
    const timer = window.setInterval(() => setElapsed(Date.now() - startedAt), 250);
    return () => window.clearInterval(timer);
  }, [state, startedAt]);

  if (entered) return <>{children}</>;
  if (state === 'checking') return <div className="wake-blank" aria-busy="true" />;

  return (
    <div className="wake" role="dialog" aria-modal="true" aria-labelledby="wake-title">
      <div className="wake__card">
        <svg className="wake__star" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 1l2.6 6.3L21 4.6l-2.7 6.4L23 12l-4.7 1 2.7 6.4-6.4-2.7L12 23l-2.6-6.3L3 19.4 5.7 13 1 12l4.7-1L3 4.6l6.4 2.7z" fill="none" stroke="currentColor" strokeWidth="1" />
        </svg>
        {state === 'waking' ? <Waking elapsed={elapsed} /> : state === 'awake' ? <Ready onContinue={() => setEntered(true)} /> : <Failed onRetry={retry} />}
      </div>
    </div>
  );
}

function Waking({ elapsed }: { elapsed: number }) {
  const pct = progress(elapsed);
  return (
    <>
      <h1 id="wake-title" className="wake__title">
        Raahgir is on its way
      </h1>
      <p className="wake__status" aria-live="polite">
        {stageText(elapsed)}.
      </p>
      <div className="wake__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Starting the server">
        <span style={{ width: `${pct}%` }} />
      </div>
      <p className="wake__meta">
        {Math.floor(elapsed / 1000)} s. Our server rests when nobody is around; the first visit after a quiet spell wakes it, usually within a minute.
      </p>
      <StarGame />
    </>
  );
}

function Ready({ onContinue }: { onContinue: () => void }) {
  const [left, setLeft] = useState(AUTO_CONTINUE_S);
  useEffect(() => {
    if (left <= 0) {
      onContinue();
      return;
    }
    const timer = window.setTimeout(() => setLeft((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left, onContinue]);
  return (
    <>
      <h1 id="wake-title" className="wake__title">
        Raahgir is ready
      </h1>
      <div className="wake__bar wake__bar--done" aria-hidden="true">
        <span style={{ width: '100%' }} />
      </div>
      <p className="wake__status" aria-live="polite">
        Taking you in {left} s.
      </p>
      <button type="button" className="c-button" onClick={onContinue} autoFocus>
        Continue
      </button>
    </>
  );
}

function Failed({ onRetry }: { onRetry: () => void }) {
  return (
    <>
      <h1 id="wake-title" className="wake__title">
        The server did not answer
      </h1>
      <p className="wake__status" aria-live="polite">
        It may be restarting, or your connection dropped. Nothing you entered is lost: it is kept in this browser. Try again in a minute.
      </p>
      <button type="button" className="c-button" onClick={onRetry} autoFocus>
        Try again
      </button>
    </>
  );
}

/* ---------------- Catch the stars: each one turns over a fact about Rajasthan ---------------- */

const BEST_KEY = 'raahgir.wake.best';
const readBest = () => {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
};
const randomSpot = () => ({ x: 10 + Math.random() * 80, y: 14 + Math.random() * 72, id: Math.random() });

function StarGame() {
  const [playing, setPlaying] = useState(false);
  const [score, setScore] = useState(0);
  const [missed, setMissed] = useState(0);
  const [best, setBest] = useState(readBest);
  const [spot, setSpot] = useState(randomSpot);
  const [fact, setFact] = useState<string | null>(null);
  const order = useRef(Math.floor(Math.random() * FACTS.length));

  // Stars stay a little shorter and get smaller as the score climbs.
  const lifeMs = Math.max(650, 1700 - score * 45);
  const size = Math.max(26, 46 - score);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      setMissed((value) => value + 1);
      setSpot(randomSpot());
    }, lifeMs);
    return () => window.clearTimeout(timer);
  }, [playing, spot, lifeMs]);

  const start = () => {
    setScore(0);
    setMissed(0);
    setFact(null);
    setSpot(randomSpot());
    setPlaying(true);
  };

  const catchStar = () => {
    const next = score + 1;
    setScore(next);
    if (next > best) {
      setBest(next);
      try {
        localStorage.setItem(BEST_KEY, String(next));
      } catch {
        // The best score is a nicety.
      }
    }
    setFact(FACTS[order.current++ % FACTS.length]!);
    setSpot(randomSpot());
  };

  return (
    <div className="wake__game">
      <div className="wake__score">
        <span>
          Caught <b>{score}</b>
        </span>
        <span>
          Missed <b>{missed}</b>
        </span>
        <span>
          Best <b>{best}</b>
        </span>
      </div>
      <div className="wake__arena">
        {playing ? (
          <button key={spot.id} type="button" className="wake__target" aria-label="Catch the star" onClick={catchStar} style={{ left: `${spot.x}%`, top: `${spot.y}%`, width: size, height: size }}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 1l2.6 6.3L21 4.6l-2.7 6.4L23 12l-4.7 1 2.7 6.4-6.4-2.7L12 23l-2.6-6.3L3 19.4 5.7 13 1 12l4.7-1L3 4.6l6.4 2.7z" />
            </svg>
          </button>
        ) : (
          <button type="button" className="c-button c-button--quiet" onClick={start}>
            Catch the stars while you wait
          </button>
        )}
      </div>
      <p className="wake__fact" aria-live="polite">
        {fact ?? 'Every star you catch turns over something true about Rajasthan.'}
      </p>
    </div>
  );
}

/**
 * On the start page nothing needs the server yet, so it is not held back: a quiet line says the
 * server is waking while the family fills in their trip, and disappears once it is ready.
 */
export function WakeNote() {
  const { state, retry } = useWake();
  if (state === 'awake' || state === 'checking') return null;
  return (
    <p className="wake-note" role="status">
      {state === 'waking' ? (
        <>
          <span className="wake-note__dot" aria-hidden="true" />
          Waking our server after a quiet spell. Fill in your trip meanwhile; it will be ready before you need it.
        </>
      ) : (
        <>
          The server did not answer.{' '}
          <button type="button" className="c-link" onClick={retry}>
            Try again
          </button>
        </>
      )}
    </p>
  );
}
