import { useState } from 'react';
import { adminApi, type Period, type TrafficData, type TrafficPoint } from '../../../adminApi';
import { Badge, Loading, LoadError, Stat } from '../../../components/kit';
import { Button } from '../../../components/ui';
import { BarList, ColumnChart, LineChart } from './charts';
import { LATENCY, RequestTable, Section, UserLink, VisitorLink, bytes, istDate, istExact, istStamp, istTime, ms, n, pct, usePoll, where } from './common';

const DAY = 86_400_000;
const IST_OFFSET = 330 * 60_000;
/** Midnight in India at the start of a day written 2026-12-22. */
const dayStart = (day: string) => Date.parse(`${day}T00:00:00+05:30`);
const istToday = () => new Date(Date.now() + IST_OFFSET).toISOString().slice(0, 10);
const wholeDay = (day: string): Period => ({ from: new Date(dayStart(day)).toISOString(), to: new Date(dayStart(day) + DAY).toISOString() });
const dayBefore = (day: string) => new Date(dayStart(day) - DAY + IST_OFFSET).toISOString().slice(0, 10);

const PRESETS: Array<{ label: string; period: () => Period }> = [
  { label: 'Last hour', period: () => ({ hours: 1 }) },
  { label: 'Today', period: () => wholeDay(istToday()) },
  { label: 'Yesterday', period: () => wholeDay(dayBefore(istToday())) },
  { label: '24 hours', period: () => ({ hours: 24 }) },
  { label: '7 days', period: () => ({ hours: 168 }) },
  { label: '30 days', period: () => ({ hours: 720 }) },
  { label: '90 days', period: () => ({ hours: 2160 }) },
  { label: 'Since launch', period: () => ({ from: 'all' }) },
];

interface View { name: string; period: Period }

/** Who came, when, and how fast the server answered. Any column opens into smaller steps: month, day, hour, minute, second. */
export function Traffic() {
  const [views, setViews] = useState<View[]>(() => {
    const day = new URLSearchParams(window.location.search).get('day');
    return [day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? { name: day, period: wholeDay(day) } : { name: 'Today', period: wholeDay(istToday()) }];
  });
  const view = views.at(-1)!;
  const key = JSON.stringify(view.period);
  const { data, error, reload } = usePoll(async () => ({ key, d: await adminApi.traffic(view.period) }), 30_000, false, [key]);
  const ready = data?.key === key ? data.d : null;
  const show = (next: View) => setViews([next]);
  const day = /^\d{4}/.test(view.name) ? view.name : view.name === 'Today' ? istToday() : view.name === 'Yesterday' ? dayBefore(istToday()) : '';
  return (
    <>
      <div className="ad-period">
        {PRESETS.map((p) => (
          <button key={p.label} type="button" className={`ad-chip ${view.name === p.label ? 'is-on' : ''}`} aria-pressed={view.name === p.label} onClick={() => show({ name: p.label, period: p.period() })}>{p.label}</button>
        ))}
        <label className="ad-check">
          Any day <input className="input" type="date" value={day} max={istToday()} onChange={(e) => e.target.value && show({ name: e.target.value, period: wholeDay(e.target.value) })} />
        </label>
        {views.length > 1 ? <Button size="sm" onClick={() => setViews((all) => all.slice(0, -1))}>← Zoom out</Button> : null}
      </div>
      {error && !ready ? <LoadError error={error} onRetry={() => void reload()} /> : !ready ? <Loading /> : (
        <Body d={ready} onZoom={ready.unit === 'second' ? undefined : (p) => setViews((all) => [...all, { name: '', period: { from: p.at, to: p.until } }])} />
      )}
    </>
  );
}

const SMALLER = { month: 'day by day', day: 'hour by hour', hour: 'minute by minute', minute: 'second by second', second: '' } as const;

function Body({ d, onZoom }: { d: TrafficData; onZoom?: (point: TrafficPoint) => void }) {
  const day = (at: string) => istStamp(at).split(',')[0]!;
  const sameDay = d.series.length > 0 && day(d.series[0]!.at) === day(d.series.at(-1)!.at);
  const label = (at: string) => (d.unit === 'month' ? new Date(at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'short', year: '2-digit' }) : d.unit === 'day' ? day(at) : d.unit === 'second' ? istTime(at, true) : sameDay ? istTime(at) : istStamp(at));
  /** The exact stretch of time a column covers. */
  const full = (p: TrafficPoint) => (d.unit === 'month' ? label(p.at) : d.unit === 'day' ? istDate(p.at) : d.unit === 'second' ? `${day(p.at)}, ${istTime(p.at, true)}` : d.unit === 'minute' ? istStamp(p.at) : `${istStamp(p.at)} to ${istTime(p.until)}`);
  const t = d.totals;
  const pick = onZoom ? { onPick: (i: number) => onZoom(d.series[i]!) } : {};
  const hint = onZoom ? { ...pick, pickHint: `Click a column to see it ${SMALLER[d.unit]}.` } : {};
  const busiest = d.hourOfDay.reduce((a, b) => (b.visitors > a.visitors ? b : a));
  const hh = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
  const rows = d.series.filter((s) => s.visitors || s.requests || s.pageViews || s.signups || s.plans).reverse();
  return (
    <>
      <p className="ad-saved">
        <strong>{istStamp(d.since)}</strong> to <strong>{Date.parse(d.until) > Date.now() - 60_000 ? 'now' : istStamp(d.until)}</strong> (IST).{' '}
        {d.saved.first ? <>Saved since {istDate(d.saved.first)}: <strong>{n(d.saved.records)}</strong> visits and requests. Nothing is deleted automatically.</> : null}
      </p>
      <div className="stats-grid">
        <Stat label="Visitors" value={n(t.visitors)} hint={`${n(d.series.reduce((sum, s) => sum + s.newVisitors, 0))} here for the first time · ${n(t.pageViews)} page views`} />
        <Stat label="Signed-in people" value={n(t.users)} hint="Distinct accounts" />
        <Stat label="API requests" value={n(t.requests)} hint={`${bytes(t.bytes)} sent · ${n(t.ips)} IP addresses`} />
        <Stat label="Response time" value={ms(t.p50Ms)} hint={`typical · p95 ${ms(t.p95Ms)} · p99 ${ms(t.p99Ms)} · slowest ${ms(t.maxMs)}`} />
        <Stat label="Server errors" value={n(t.serverErrors)} hint={`${t.errorRate}% · ${n(t.clientErrors)} client errors (4xx)`} />
      </div>

      <Section title="Visitors over time" hint="How many people opened a page, and when. Someone who comes back in another column is counted there too.">
        <ColumnChart label="Visitors over time" height={210} points={d.series.map((s) => ({ label: label(s.at), full: full(s), value: s.visitors, note: `${n(s.newVisitors)} new · ${n(s.pageViews)} page views` }))} {...hint} />
      </Section>
      <div className="ad-grid2">
        <Section title="Requests over time" hint="Calls to the server. Bright red is server errors.">
          <ColumnChart label="Requests over time" color="var(--ad-accent-2)" points={d.series.map((s) => ({ label: label(s.at), full: full(s), value: s.requests, extra: s.errors }))} {...pick} />
        </Section>
        <Section title="Response time" hint="Measured on the server. 95% of requests are faster than p95.">
          <LineChart label="Response time" lines={LATENCY} height={170} format={ms} points={d.series.map((s) => ({ label: label(s.at), full: full(s), values: [s.p50Ms, s.p95Ms, s.p99Ms] }))} {...pick} />
        </Section>
      </div>

      <Section
        title="Every number, by time"
        hint="The figures behind the charts, newest first. Times with nothing recorded are left out."
        actions={<a className="button button--secondary button--sm" href={adminApi.exportRequests(d.since, d.until)}>Download this period (CSV)</a>}
      >
        {rows.length === 0 ? <p className="muted ad-empty">Nothing recorded in this period.</p> : (
          <div className="table-wrap ad-scroll">
            <table className="table ad-table">
              <thead><tr><th>Time (IST)</th><th>Visitors</th><th>New</th><th>Page views</th><th>Sign-ups</th><th>Plans</th><th>Requests</th><th>4xx</th><th>5xx</th><th>p50</th><th>p95</th><th>p99</th><th>Slowest</th></tr></thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.at}>
                    <td className="ad-nowrap">{onZoom ? <button type="button" className="ad-textbutton" onClick={() => onZoom(s)}>{full(s)}</button> : full(s)}</td>
                    <td><strong>{n(s.visitors)}</strong></td><td>{n(s.newVisitors)}</td><td>{n(s.pageViews)}</td><td>{n(s.signups)}</td><td>{n(s.plans)}</td><td>{n(s.requests)}</td><td>{n(s.clientErrors)}</td>
                    <td>{s.errors ? <Badge tone="warning">{s.errors}</Badge> : 0}</td>
                    <td className="ad-nowrap">{ms(s.p50Ms)}</td><td className="ad-nowrap">{ms(s.p95Ms)}</td><td className="ad-nowrap">{ms(s.p99Ms)}</td><td className="ad-nowrap">{ms(s.maxMs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="Each visit" hint={`Every page opened, with its exact time.${t.pageViews > d.visits.length ? ` Showing the newest ${n(d.visits.length)} of ${n(t.pageViews)}; the CSV has them all.` : ''}`}>
        {d.visits.length === 0 ? <p className="muted ad-empty">Nobody opened a page in this period.</p> : (
          <div className="table-wrap ad-scroll">
            <table className="table ad-table">
              <thead><tr><th>Time (IST)</th><th>Who</th><th>Page</th><th>Came from</th><th>Where</th><th>Device</th></tr></thead>
              <tbody>
                {d.visits.map((v) => (
                  <tr key={v.id}>
                    <td className="ad-nowrap">{istExact(v.at)}</td>
                    <td className="ad-nowrap">{v.userId ? <UserLink id={v.userId}>{v.name}</UserLink> : <VisitorLink id={v.visitorId} />}</td>
                    <td><code className="ad-code">{v.path}</code></td>
                    <td>{v.source ?? 'Direct'}</td>
                    <td>{where(v.city, v.country, v.ip)}</td>
                    <td className="ad-nowrap">{v.device}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="ad-grid2">
        <Section title="Where people come from" hint="Site that sent each visitor.">
          <BarList items={d.referrers.map((r) => ({ label: r.source, value: r.visitors }))} />
        </Section>
        <Section title="Pages visited">
          <BarList items={d.topPages.map((p) => ({ label: p.path, value: p.views, hint: `${p.visitors} visitors` }))} />
        </Section>
        <Section title="Countries" hint="From the hosting network's location header; blank when running without one.">
          <BarList items={d.countries.map((c) => ({ label: c.country, value: c.people, hint: `${n(c.requests)} requests` }))} />
        </Section>
        <Section title="Cities">
          <BarList items={d.cities.map((c) => ({ label: `${c.city}${c.country ? `, ${c.country}` : ''}`, value: c.people }))} empty="No city data. It appears when a CDN such as Vercel passes location headers." />
        </Section>
        <Section title="Browsers">
          <BarList items={d.browsers.map((b) => ({ label: b.name, value: b.people }))} />
        </Section>
        <Section title="Systems and devices">
          <BarList items={[...d.systems, ...d.deviceKinds].map((b) => ({ label: b.name, value: b.people }))} />
        </Section>
      </div>

      <Section title="Busiest hours (IST)" hint="Visitors by hour of the day, all days of this period together.">
        <ColumnChart label="Visitors by hour of day" height={120} points={d.hourOfDay.map((h) => ({ label: hh(h.hour), full: `${hh(h.hour)} to ${hh((h.hour + 1) % 24)}`, value: h.visitors, note: `${n(h.requests)} requests` }))} />
        {busiest.visitors ? <p className="muted">Busiest: {hh(busiest.hour)} to {hh((busiest.hour + 1) % 24)}, {n(busiest.visitors)} visitors.</p> : null}
      </Section>

      <Section title="Endpoints" hint="Sorted by volume.">
        <div className="table-wrap">
          <table className="table ad-table">
            <thead>
              <tr>
                <th>Endpoint</th>
                <th>Requests</th>
                <th>Avg</th>
                <th>p95</th>
                <th>Slowest</th>
                <th>5xx</th>
                <th>4xx</th>
              </tr>
            </thead>
            <tbody>
              {d.routes.map((r) => (
                <tr key={r.route}>
                  <td>
                    <code className="ad-code">{r.route}</code>
                  </td>
                  <td>{n(r.requests)}</td>
                  <td>{ms(r.avgMs)}</td>
                  <td>{ms(r.p95Ms)}</td>
                  <td>{ms(r.maxMs)}</td>
                  <td>{r.serverErrors ? <Badge tone="warning">{r.serverErrors}</Badge> : 0}</td>
                  <td>{r.clientErrors ? <Badge tone="info">{r.clientErrors}</Badge> : 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <div className="ad-grid2">
        <Section title="Status codes">
          <BarList items={d.statusClasses.map((s) => ({ label: s.class, value: s.requests, hint: pct(s.requests, t.requests) }))} />
        </Section>
        <Section title="Busiest IP addresses" hint="Useful for spotting bots and abuse.">
          <div className="table-wrap">
            <table className="table ad-table">
              <thead>
                <tr>
                  <th>IP</th>
                  <th>Requests</th>
                  <th>Failed</th>
                  <th>Accounts</th>
                </tr>
              </thead>
              <tbody>
                {d.topIps.map((ip) => (
                  <tr key={ip.ip}>
                    <td>
                      {ip.ip}
                      <div className="meta">{ip.location}</div>
                    </td>
                    <td>{n(ip.requests)}</td>
                    <td>{ip.failed}</td>
                    <td>{ip.users}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      </div>

      <Section title="Slowest requests">
        <RequestTable rows={d.slowest} />
      </Section>
    </>
  );
}
