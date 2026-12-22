import { useState, type ReactNode } from 'react';
import { n } from './common';

/** Small dependency-free charts for the operator's console. */

/** Round steps for the scale on the left, whole numbers only when the values are counts. */
function scaleOf(peak: number, whole: boolean): number[] {
  const rough = Math.max(peak, whole ? 1 : 0.1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  let step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((v) => v >= rough)!;
  if (whole) step = Math.max(1, Math.ceil(step));
  const marks: number[] = [];
  for (let v = 0; ; v += step) {
    marks.push(v);
    if (v >= peak) return marks.length > 1 ? marks : [0, step];
  }
}

/** Which points get their time written below: evenly spaced, at most `most`. */
const tickEvery = (count: number, most: number) => Math.max(1, Math.ceil(count / most));

function Frame({ marks, format, labels, height, children, onLeave }: { marks: number[]; format: (value: number) => string; labels: string[]; height: number; children: ReactNode; onLeave: () => void }) {
  const top = marks.at(-1)!;
  const every = tickEvery(labels.length, 8);
  return (
    <div className="ad-plot">
      <div className="ad-plot__scale" style={{ height }} aria-hidden="true">
        {marks.map((m) => (
          <span key={m} style={{ bottom: `${(m / top) * 100}%` }}>{format(m)}</span>
        ))}
      </div>
      <div className="ad-plot__area" style={{ height }} onMouseLeave={onLeave}>
        {marks.map((m) => <i key={m} className="ad-plot__line" style={{ bottom: `${(m / top) * 100}%` }} />)}
        {children}
      </div>
      <div className="ad-plot__times" aria-hidden="true">
        {labels.map((label, i) => (i % every === 0 ? <span key={i} className={(i / every) % 2 ? 'ad-plot__minor' : undefined} style={{ left: `${((i + 0.5) / labels.length) * 100}%` }}>{label}</span> : null))}
      </div>
    </div>
  );
}

export interface ColumnPoint { label: string; value: number; extra?: number; /** Exact period, shown on hover. */ full?: string; note?: string }

/** Columns with a scale, the number on top of each column, times below and the exact figures on hover. `onPick` opens a column. */
export function ColumnChart({ points, height = 170, color = 'var(--ad-accent)', errorColor = 'var(--ad-bad)', label, format = n, onPick, pickHint }: {
  points: ColumnPoint[];
  height?: number;
  color?: string;
  errorColor?: string;
  label: string;
  format?: (value: number) => string;
  onPick?: (index: number) => void;
  pickHint?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const peak = Math.max(0, ...points.map((p) => p.value));
  const marks = scaleOf(peak, true);
  const top = marks.at(-1)!;
  const best = points.findIndex((p) => p.value === peak);
  const shown = hover === null ? null : points[hover];
  const describe = (p: ColumnPoint) => `${p.full ?? p.label}: ${format(p.value)}${p.extra ? ` · ${n(p.extra)} errors` : ''}${p.note ? ` · ${p.note}` : ''}`;
  const numbers = points.length <= 31;
  return (
    <div className="ad-chart" role="group" aria-label={label}>
      <div className="ad-chart__tip" aria-live="polite">
        {shown ? <strong>{describe(shown)}</strong> : peak ? `Highest: ${format(peak)} · ${points[best]!.full ?? points[best]!.label}` : 'Nothing in this period.'}
        {onPick && pickHint ? <span className="muted"> {pickHint}</span> : null}
      </div>
      <Frame marks={marks} format={format} labels={points.map((p) => p.label)} height={height} onLeave={() => setHover(null)}>
        <div className={`ad-chart__bars ${points.length > 80 ? 'ad-chart__bars--tight' : ''}`}>
          {points.map((p, i) => {
            const bar = (
              <span className="ad-chart__bar" style={{ height: `${(p.value / top) * 100}%`, minHeight: p.value ? 3 : 0, background: color }}>
                {numbers && p.value ? <b className="ad-chart__num">{format(p.value)}</b> : null}
                {p.extra ? <span className="ad-chart__err" style={{ height: `${Math.min(100, (p.extra / p.value) * 100)}%`, background: errorColor }} /> : null}
              </span>
            );
            const props = { className: 'ad-chart__col', onMouseEnter: () => setHover(i), onFocus: () => setHover(i) };
            return onPick
              ? <button key={i} type="button" {...props} aria-label={describe(p)} onClick={() => onPick(i)}>{bar}</button>
              : <div key={i} {...props}>{bar}</div>;
          })}
        </div>
      </Frame>
    </div>
  );
}

/** Lines over the same times, one scale. Gaps mean nothing was asked of the server then. */
export function LineChart({ points, lines, height = 190, label, format, onPick }: {
  points: Array<{ label: string; full?: string; values: Array<number | null> }>;
  lines: Array<{ name: string; color: string }>;
  height?: number;
  label: string;
  format: (value: number) => string;
  onPick?: (index: number) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const marks = scaleOf(Math.max(0, ...points.flatMap((p) => p.values.map((v) => v ?? 0))), false);
  const top = marks.at(-1)!;
  const x = (i: number) => ((i + 0.5) / points.length) * 100;
  const y = (v: number) => 100 - (v / top) * 100;
  const shown = hover === null ? null : points[hover];
  const path = (k: number) => points.map((p, i) => { const v = p.values[k]; return v === null || v === undefined ? '' : `${i && points[i - 1]!.values[k] !== null ? 'L' : 'M'}${x(i)} ${y(v)}`; }).join('');
  /** A point with nothing on either side has no line to show it. */
  const alone = (k: number, i: number) => points.length <= 31 || ((points[i - 1]?.values[k] ?? null) === null && (points[i + 1]?.values[k] ?? null) === null);
  return (
    <div className="ad-chart" role="group" aria-label={label}>
      <div className="ad-chart__tip" aria-live="polite">
        {shown ? <strong>{shown.full ?? shown.label}</strong> : null}
        {lines.map((line, k) => (
          <span key={line.name} className="ad-key"><i style={{ background: line.color }} />{line.name}{shown ? <strong> {shown.values[k] === null ? 'no requests' : format(shown.values[k]!)}</strong> : null}</span>
        ))}
      </div>
      <Frame marks={marks} format={format} labels={points.map((p) => p.label)} height={height} onLeave={() => setHover(null)}>
        <svg className="ad-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {lines.map((line, k) => <path key={line.name} d={path(k)} fill="none" stroke={line.color} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
        </svg>
        {lines.map((line, k) => points.map((p, i) => (p.values[k] !== null && (i === hover || alone(k, i)) ? <i key={`${k}-${i}`} className="ad-dotmark" style={{ left: `${x(i)}%`, top: `${y(p.values[k]!)}%`, background: line.color }} /> : null)))}
        <div className="ad-chart__bars ad-chart__bars--tight">
          {points.map((_, i) => <div key={i} className={`ad-chart__col ${onPick ? 'ad-chart__col--pick' : ''}`} onMouseEnter={() => setHover(i)} onClick={onPick ? () => onPick(i) : undefined} />)}
        </div>
      </Frame>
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
