import { useState } from 'react';
import { n } from './common';

/** Small dependency-free SVG charts for the operator's console. */

export function ColumnChart({ points, height = 150, color = 'var(--ad-accent)', errorColor = 'var(--ad-bad)', label, format = n }: {
  points: Array<{ label: string; value: number; extra?: number }>;
  height?: number;
  color?: string;
  errorColor?: string;
  label: string;
  format?: (value: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const peak = Math.max(1, ...points.map((p) => p.value));
  const shown = hover === null ? null : points[hover];
  return (
    <div className="ad-chart" role="img" aria-label={label}>
      <div className="ad-chart__tip">{shown ? `${shown.label}: ${format(shown.value)}${shown.extra ? ` · ${n(shown.extra)} errors` : ''}` : `Peak ${format(peak)}`}</div>
      <div className="ad-chart__bars" style={{ height }} onMouseLeave={() => setHover(null)}>
        {points.map((p, i) => (
          <div key={i} className="ad-chart__col" onMouseEnter={() => setHover(i)} title={`${p.label}: ${format(p.value)}`}>
            <span className="ad-chart__bar" style={{ height: `${Math.max(p.value ? 3 : 0, (p.value / peak) * 100)}%`, background: color }}>
              {p.extra ? <span className="ad-chart__err" style={{ height: `${Math.min(100, (p.extra / p.value) * 100)}%`, background: errorColor }} /> : null}
            </span>
          </div>
        ))}
      </div>
      <div className="ad-chart__axis">
        <span>{points[0]?.label}</span>
        <span>{points.at(-1)?.label}</span>
      </div>
    </div>
  );
}

export function BarList({ items, format = n, empty = 'No data in this period.' }: { items: Array<{ label: string; value: number; hint?: string }>; format?: (value: number) => string; empty?: string }) {
  if (items.length === 0) return <p className="muted ad-empty">{empty}</p>;
  const peak = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="ad-barlist">
      {items.map((item) => (
        <li key={item.label}>
          <div className="ad-barlist__row">
            <span className="ad-barlist__label" title={item.label}>
              {item.label}
            </span>
            <span className="ad-barlist__value">
              {format(item.value)}
              {item.hint ? <em> {item.hint}</em> : null}
            </span>
          </div>
          <span className="ad-barlist__track">
            <span style={{ width: `${(item.value / peak) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Funnel({ steps }: { steps: Array<{ label: string; value: number }> }) {
  const top = Math.max(1, steps[0]?.value ?? 1);
  return (
    <ol className="ad-funnel">
      {steps.map((step, i) => (
        <li key={step.label}>
          <div className="ad-funnel__bar" style={{ width: `${Math.max(4, (step.value / top) * 100)}%` }}>
            <strong>{n(step.value)}</strong> {step.label}
          </div>
          <span className="muted">{i === 0 ? '' : steps[i - 1]!.value ? `${Math.round((step.value / steps[i - 1]!.value) * 100)}% of previous step` : ''}</span>
        </li>
      ))}
    </ol>
  );
}

export function Delta({ now, before }: { now: number; before: number }) {
  if (!before && !now) return <span className="muted">no change</span>;
  if (!before) return <span className="ad-up">new</span>;
  const change = Math.round(((now - before) / before) * 100);
  return <span className={change >= 0 ? 'ad-up' : 'ad-down'}>{change >= 0 ? '▲' : '▼'} {Math.abs(change)}% vs previous</span>;
}

export function LiveDot({ on }: { on: boolean }) {
  return <span className={`ad-dot ${on ? 'ad-dot--on' : ''}`} aria-hidden="true" />;
}
