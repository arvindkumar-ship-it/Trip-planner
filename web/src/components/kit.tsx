import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../api';
import { Link } from '../router';
import { Button } from './ui';

/* ------------------------------------------------------------------------------------------
 * Formatting
 * ---------------------------------------------------------------------------------------- */

export const formatInr = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: paise % 100 === 0 ? 0 : 2 })}`;

export function formatWhen(iso: string, withTime = false) {
  return new Date(iso).toLocaleString('en-IN', withTime ? { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

export function timeAgo(iso: string) {
  const seconds = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  return formatWhen(iso);
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('') || '?';

/* ------------------------------------------------------------------------------------------
 * Data loading
 * ---------------------------------------------------------------------------------------- */

export type Load<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'failed'; error: ApiError | Error };

/** Loads once on mount (and when `deps` change); `reload` refetches without flashing the old data away. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [state, setState] = useState<Load<T>>({ status: 'loading' });
  const latest = useRef(0);
  const run = useCallback(() => {
    const id = ++latest.current;
    return load().then(
      (data) => id === latest.current && setState({ status: 'ready', data }),
      (error: Error) => id === latest.current && setState({ status: 'failed', error }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    setState({ status: 'loading' });
    void run();
  }, [run]);
  return { state, reload: run, setData: (data: T) => setState({ status: 'ready', data }) };
}

/** Runs an action, tracking busy state and the error message to show. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async <T,>(action: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError(null);
    try {
      return await action();
    } catch (caught) {
      setError((caught as Error).message);
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, setError, run };
}

/* ------------------------------------------------------------------------------------------
 * Pieces
 * ---------------------------------------------------------------------------------------- */

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <p className="loading-line muted" role="status">
      <span className="button__spinner" aria-hidden="true" /> {label}
    </p>
  );
}

/** Like Loading, but explains the wait if the server is slow (free hosting sleeps when idle). */
export function WakingLoader() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 3500);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className="content">
      <Loading label={slow ? 'Waking up the server…' : 'Loading…'} />
      {slow ? <p className="meta muted">First load after a quiet spell can take up to a minute. Please keep this tab open.</p> : null}
    </div>
  );
}

export function LoadError({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div className="notice notice--error" role="alert">
      {error.message}{' '}
      {onRetry ? (
        <Button size="sm" variant="tertiary" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty rg-empty rg-card">
      <h3>{title}</h3>
      {children ? <p>{children}</p> : null}
      {action ? <div className="empty__action">{action}</div> : null}
    </div>
  );
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'info' | 'split'; children: ReactNode }) {
  return <span className={`badge badge--${tone}`}>{children}</span>;
}

export function Avatar({ name, size = 40, tint = 0 }: { name: string; size?: number; tint?: number }) {
  const slot = (tint % 6) + 1;
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38, background: `var(--member-${slot})`, color: `var(--member-ink-${slot})` }} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="stat rg-card">
      <span className="stat__label">{label}</span>
      <span className="stat__value">{value}</span>
      {hint ? <span className="stat__hint">{hint}</span> : null}
    </div>
  );
}

/** used / limit with a bar; turns butter at 80% and coral when full. */
export function UsageMeter({ label, used, limit, extra }: { label: string; used: number; limit: number; extra?: ReactNode }) {
  const share = limit === 0 ? 1 : Math.min(1, used / limit);
  const tone = limit === 0 ? 'off' : share >= 1 ? 'full' : share >= 0.8 ? 'high' : 'ok';
  return (
    <div className={`usage usage--${tone}`}>
      <div className="usage__top">
        <span>{label}</span>
        <span className="usage__numbers">{limit === 0 ? 'Not included' : `${used.toLocaleString('en-IN')} / ${limit.toLocaleString('en-IN')}`}</span>
      </div>
      <div className="usage__bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used}>
        <span style={{ width: `${share * 100}%` }} />
      </div>
      {extra ? <p className="meta">{extra}</p> : null}
    </div>
  );
}

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button:not(.modal__close)')?.focus();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      previous?.focus();
    };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal rg-card" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref}>
        <div className="modal__head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="modal__close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="modal__body">{children}</div>
        {footer ? <div className="modal__foot">{footer}</div> : null}
      </div>
    </div>
  );
}

export function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const id = useId();
  return (
    <div className="copy-field">
      <label className="visually-hidden" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="input" readOnly value={value} onFocus={(event) => event.currentTarget.select()} />
      <Button
        size="sm"
        onClick={() =>
          navigator.clipboard?.writeText(value).then(
            () => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1800);
            },
            () => undefined,
          )
        }
      >
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  );
}

/** Shown when the server says a feature needs a higher plan. */
export function UpgradeNotice({ message }: { message: string }) {
  return (
    <div className="notice notice--warning upgrade-notice" role="status">
      <span>{message}</span>
      <Link className="button button--primary button--sm" to="/app/settings/billing">
        See plans
      </Link>
    </div>
  );
}

export function ErrorOrUpgrade({ error, code }: { error: string | null; code?: string }) {
  if (!error) return null;
  if (code === 'upgrade_required' || code === 'quota_exceeded') return <UpgradeNotice message={error} />;
  return (
    <div className="notice notice--error" role="alert">
      {error}
    </div>
  );
}

export const isUpgradeError = (error: unknown) => error instanceof ApiError && (error.code === 'upgrade_required' || error.code === 'quota_exceeded');
