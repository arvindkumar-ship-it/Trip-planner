import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from '../../../router';
import { Badge, Modal } from '../../../components/kit';
import { Button } from '../../../components/ui';
import type { RequestRow } from '../../../adminApi';

/* Formatting: the operator reads times in India Standard Time. */

const IST = 'Asia/Kolkata';
export const n = (value: number) => value.toLocaleString('en-IN');
export const ms = (value: number | null) => (value === null ? '—' : value >= 1000 ? `${(value / 1000).toFixed(2)} s` : value >= 100 || Number.isInteger(value) ? `${Math.round(value)} ms` : `${value.toFixed(1)} ms`);
export const bytes = (value: number) => (value > 1e9 ? `${(value / 1e9).toFixed(2)} GB` : value > 1e6 ? `${(value / 1e6).toFixed(1)} MB` : value > 1e3 ? `${Math.round(value / 1e3)} KB` : `${value} B`);
export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
export const istTime = (iso: string, seconds = false) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: IST, hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), hour12: false });
export const istDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric' });
export const istStamp = (iso: string) => `${new Date(iso).toLocaleDateString('en-IN', { timeZone: IST, day: 'numeric', month: 'short' })}, ${istTime(iso)}`;
/** To the millisecond, as it was recorded: 22 Dec, 23:10:45.128 */
export const istExact = (iso: string) => `${istStamp(iso).split(',')[0]}, ${istTime(iso, true)}.${iso.slice(20, 23)}`;
export const ago = (iso: string | null) => {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 10) return 'just now';
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
};
export const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 1000) / 10}%` : '—');
export const cityName = (id: string) => id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** The three response-time lines, the same everywhere. */
export const LATENCY = [{ name: 'p50', color: 'var(--ad-p50)' }, { name: 'p95', color: 'var(--ad-p95)' }, { name: 'p99', color: 'var(--ad-p99)' }];

export function StatusBadge({ status }: { status: number }) {
  return <Badge tone={status >= 500 ? 'warning' : status >= 400 ? 'info' : 'success'}>{status}</Badge>;
}

export const where = (city: string | null, country: string | null, ip: string | null) => [[city, country].filter(Boolean).join(', '), ip].filter(Boolean).join(' · ') || '—';

/** One reusable table of requests: live feed, user history, request explorer. */
export function RequestTable({ rows, showUser = true }: { rows: RequestRow[]; showUser?: boolean }) {
  if (rows.length === 0) return <p className="muted ad-empty">Nothing recorded yet.</p>;
  return (
    <div className="table-wrap">
      <table className="table ad-table">
        <thead>
          <tr>
            <th>Time</th>
            {showUser ? <th>Who</th> : null}
            <th>What</th>
            <th>Status</th>
            <th>Took</th>
            <th>Where from</th>
            <th>Device</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="ad-nowrap">{istExact(r.at)}</td>
              {showUser ? <td>{r.user ? <span title={r.user.email}>{r.user.name}</span> : r.visitorId ? <VisitorLink id={r.visitorId} /> : <span className="muted">visitor</span>}</td> : null}
              <td>
                <code className="ad-code">{r.kind === 'page' ? `view ${r.path}` : `${r.method} ${r.path}`}</code>
              </td>
              <td>{r.kind === 'page' ? <Badge tone="neutral">page</Badge> : <StatusBadge status={r.status} />}</td>
              <td className="ad-nowrap">{r.kind === 'page' ? '' : ms(r.ms)}</td>
              <td>{where(r.city, r.country, r.ip)}</td>
              <td className="ad-nowrap">{r.device}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Someone without an account: the last letters of their browser's own id, linking to everything they did. */
export const VisitorLink = ({ id }: { id: string }) => <Link to={`/app/admin/requests?visitorId=${encodeURIComponent(id)}`}>Visitor {id.slice(-5)}</Link>;

export const UserLink = ({ id, children }: { id: string; children: ReactNode }) => <Link to={`/app/admin/users/${id}`}>{children}</Link>;

export function Pager({ page, total, size, onPage }: { page: number; total: number; size: number; onPage: (page: number) => void }) {
  const last = Math.max(0, Math.ceil(total / size) - 1);
  return (
    <div className="ad-pager">
      <span className="muted">
        {total === 0 ? 'No results' : `${n(page * size + 1)}–${n(Math.min(total, (page + 1) * size))} of ${n(total)}`}
      </span>
      <Button size="sm" disabled={page <= 0} onClick={() => onPage(page - 1)}>
        ← Newer
      </Button>
      <Button size="sm" disabled={page >= last} onClick={() => onPage(page + 1)}>
        Older →
      </Button>
    </div>
  );
}

export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

/** Refreshes on an interval while the tab is visible; `paused` stops it. */
export function usePoll<T>(load: () => Promise<T>, everyMs: number, paused: boolean, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const latest = useRef(0);
  const run = useCallback(() => {
    const id = ++latest.current;
    return load().then(
      (value) => {
        if (id !== latest.current) return;
        setData(value);
        setError(null);
        setUpdatedAt(Date.now());
      },
      (e: Error) => id === latest.current && setError(e),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    void run();
  }, [run]);
  useEffect(() => {
    if (paused) return;
    const t = window.setInterval(() => document.visibilityState === 'visible' && void run(), everyMs);
    return () => window.clearInterval(t);
  }, [run, everyMs, paused]);
  return { data, error, updatedAt, reload: run };
}

export function PromptModal({ title, label, confirm, tone = 'primary', multiline = false, required = false, type = 'text', initial = '', onClose, onSubmit }: {
  title: string;
  label: string;
  confirm: string;
  tone?: 'primary' | 'danger';
  multiline?: boolean;
  required?: boolean;
  type?: 'text' | 'number';
  initial?: string;
  onClose: () => void;
  onSubmit: (value: string) => Promise<unknown>;
}) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSubmit(value.trim());
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="tertiary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={tone} loading={busy} disabled={required && !value.trim()} onClick={() => void submit()}>
            {confirm}
          </Button>
        </>
      }
    >
      <label className="field__label">
        {label}
        {multiline ? <textarea className="input" rows={5} value={value} onChange={(e) => setValue(e.target.value)} /> : <input className="input" type={type} value={value} onChange={(e) => setValue(e.target.value)} />}
      </label>
      {error ? <p className="notice notice--error">{error}</p> : null}
    </Modal>
  );
}

export function Section({ title, hint, actions, children }: { title: string; hint?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel rg-card ad-section">
      <div className="ad-section__head">
        <div>
          <h2>{title}</h2>
          {hint ? <p className="muted">{hint}</p> : null}
        </div>
        {actions ? <div className="ad-section__actions">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}
