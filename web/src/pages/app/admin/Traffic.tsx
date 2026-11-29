import { useState } from 'react';
import { adminApi, type TrafficData } from '../../../adminApi';
import { Badge, Loading, LoadError, Stat } from '../../../components/kit';
import { Segmented } from '../../../components/ui';
import { BarList, ColumnChart } from './charts';
import { RequestTable, Section, bytes, istDate, istStamp, istTime, ms, n, pct, usePoll } from './common';

const RANGES = [
  { value: 1, label: '1 hour' },
  { value: 6, label: '6 hours' },
  { value: 24, label: '24 hours' },
  { value: 168, label: '7 days' },
  { value: 720, label: '30 days' },
  { value: 2160, label: '90 days' },
];

export function Traffic() {
  const [hours, setHours] = useState(24);
  const { data, error, reload } = usePoll(() => adminApi.traffic(hours), 30_000, false, [hours]);
  return (
    <>
      <Segmented label="Period" value={hours} options={RANGES} onChange={setHours} />
      {!data ? error ? <LoadError error={error} onRetry={() => void reload()} /> : <Loading /> : <Body d={data} />}
    </>
  );
}

function Body({ d }: { d: TrafficData }) {
  const label = (at: string) => (d.unit === 'day' ? istDate(at) : d.unit === 'hour' ? istStamp(at) : istTime(at));
  const t = d.totals;
  const peakHour = Math.max(1, ...d.hourOfDay.map((h) => h.requests));
  return (
    <>
      <div className="stats-grid">
        <Stat label="API requests" value={n(t.requests)} hint={`${bytes(t.bytes)} sent · ${n(t.ips)} IP addresses`} />
        <Stat label="Visitors" value={n(t.visitors)} hint={`${n(t.pageViews)} page views`} />
        <Stat label="Signed-in people" value={n(t.users)} hint="Distinct accounts" />
        <Stat label="Server errors" value={n(t.serverErrors)} hint={`${t.errorRate}% · ${n(t.clientErrors)} client errors (4xx)`} />
        <Stat label="Response time" value={ms(t.avgMs)} hint={`p95 ${ms(t.p95Ms)} · p99 ${ms(t.p99Ms)}`} />
      </div>

      <Section title="Requests over time" hint="Red is server errors. Times in IST.">
        <ColumnChart label="Requests over time" points={d.series.map((s) => ({ label: label(s.at), value: s.requests, extra: s.errors }))} />
      </Section>
      <Section title="Page views over time">
        <ColumnChart label="Page views over time" color="var(--ad-accent-2)" points={d.series.map((s) => ({ label: label(s.at), value: s.pageViews }))} height={110} />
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

      <Section title="Busiest hours (IST)" hint="API requests by hour of the day in this period.">
        <ColumnChart label="Requests by hour of day" height={100} points={d.hourOfDay.map((h) => ({ label: `${String(h.hour).padStart(2, '0')}:00`, value: h.requests }))} />
        <p className="muted">Peak hour: {String(d.hourOfDay.find((h) => h.requests === peakHour)?.hour ?? 0).padStart(2, '0')}:00 with {n(peakHour)} requests.</p>
      </Section>

      <Section title="Endpoints" hint="Sorted by volume.">
        <div className="table-wrap">
          <table className="table ad-table">
            <thead>
              <tr>
                <th>Endpoint</th>
                <th>Requests</th>
                <th>Avg</th>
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
