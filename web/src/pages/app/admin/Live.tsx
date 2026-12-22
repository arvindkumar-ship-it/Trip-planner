import { useState } from 'react';
import { adminApi } from '../../../adminApi';
import { Badge, Loading, LoadError, Stat } from '../../../components/kit';
import { Button } from '../../../components/ui';
import { ColumnChart, LineChart, LiveDot } from './charts';
import { LATENCY, RequestTable, Section, UserLink, VisitorLink, ago, cityName, istExact, istStamp, istTime, ms, n, rupees, usePoll, where } from './common';

/** Right now: who is on, what they are doing, how the server is coping. Refreshes every 5 seconds. */
export function Live() {
  const [paused, setPaused] = useState(false);
  const { data, error, updatedAt, reload } = usePoll(adminApi.live, 5000, paused);
  if (!data) return error ? <LoadError error={error} onRetry={() => void reload()} /> : <Loading />;
  const { online, today, lastHour, planner } = data;
  return (
    <>
      <div className="ad-liverow">
        <span>
          <LiveDot on={!paused && !error} /> {paused ? 'Paused' : error ? 'Connection lost, retrying' : 'Live'} · updated {updatedAt ? ago(new Date(updatedAt).toISOString()) : '—'}
        </span>
        <Button size="sm" onClick={() => setPaused((p) => !p)}>
          {paused ? 'Resume' : 'Pause'}
        </Button>
        <Button size="sm" onClick={() => void reload()}>
          Refresh now
        </Button>
      </div>

      <div className="stats-grid">
        <Stat label="On the site now" value={n(online.people)} hint={`${online.signedIn} signed in · ${online.anonymous} visitors · last 5 min`} />
        <Stat label="Requests, last minute" value={n(data.rpm)} hint={`${n(lastHour.requests)} in the last hour`} />
        <Stat label="Server errors, last hour" value={n(lastHour.serverErrors)} hint={`${lastHour.errorRate}% of requests`} />
        <Stat label="Response time, last hour" value={ms(lastHour.p50Ms)} hint={`typical · p95 ${ms(lastHour.p95Ms)} · p99 ${ms(lastHour.p99Ms)} · slowest ${ms(lastHour.maxMs)}`} />
        <Stat label="Planner" value={`${planner.busy}/${planner.workers} busy`} hint={`${planner.queued} queued (max ${planner.maxQueue})`} />
      </div>

      <div className="ad-grid2">
        <Section title="Visitors per minute" hint="People who opened a page. Last 60 minutes, IST.">
          <ColumnChart label="Visitors per minute" points={data.series.map((s) => ({ label: istTime(s.at), value: s.visitors, note: `${n(s.pageViews)} page views` }))} />
        </Section>
        <Section title="Requests per minute" hint="Last 60 minutes, IST. Bright red is server errors.">
          <ColumnChart label="Requests per minute" color="var(--ad-accent-2)" points={data.series.map((s) => ({ label: istTime(s.at), value: s.requests, extra: s.errors }))} />
        </Section>
      </div>
      <Section title="Response time per minute" hint="How long the server took to answer. Half of the requests are faster than p50, 95% faster than p95, 99% faster than p99.">
        <LineChart label="Response time per minute" lines={LATENCY} format={ms} points={data.series.map((s) => ({ label: istTime(s.at), values: [s.p50Ms, s.p95Ms, s.p99Ms] }))} />
      </Section>

      <Section title="Today" hint={`Since midnight IST. Visitors are people who opened a page; requests exclude this console.`}>
        <div className="ad-tiles">
          {[
            ['Visitors', n(today.visitors)],
            ['Page views', n(today.pageViews)],
            ['Sign-ups', n(today.signups)],
            ['Sign-ins', n(today.logins)],
            ['Trips created', n(today.trips)],
            ['Plans made', n(today.plans)],
            ['API requests', n(today.requests)],
            ['Server errors', n(today.errors)],
            ['Revenue', rupees(today.revenuePaise)],
          ].map(([label, value]) => (
            <div key={label} className="ad-tile">
              <span className="muted">{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      </Section>

      <Section title={`On the site now (${n(online.people)})`} hint="Everyone active in the last 5 minutes, with or without an account. One row per browser. Click a visitor for everything they did.">
        {online.list.length === 0 ? (
          <p className="muted ad-empty">Nobody right now.</p>
        ) : (
          <div className="table-wrap">
            <table className="table ad-table">
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Page open now</th>
                  <th>Opened at</th>
                  <th>Pages today</th>
                  <th>Came from</th>
                  <th>Where</th>
                  <th>Device</th>
                  <th>First visit ever</th>
                  <th>Active</th>
                </tr>
              </thead>
              <tbody>
                {online.list.map((p) => (
                  <tr key={p.visitorId}>
                    <td>
                      {p.userId ? <UserLink id={p.userId}>{p.name}</UserLink> : <VisitorLink id={p.visitorId} />}
                      <div className="meta">{p.email ?? 'no account'}</div>
                    </td>
                    <td><code className="ad-code">{p.path ?? '—'}</code></td>
                    <td className="ad-nowrap">{p.openedAt ? istExact(p.openedAt) : '—'}</td>
                    <td>{n(p.pagesToday)}</td>
                    <td>{p.source}</td>
                    <td>{where(p.city, p.country, p.ip)}</td>
                    <td>{p.device}</td>
                    <td className="ad-nowrap">{p.firstAt ? istStamp(p.firstAt) : '—'}</td>
                    <td className="ad-nowrap">{ago(p.lastAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {planner.running.length > 0 ? (
        <Section title={`Plans running now (${planner.running.length})`}>
          <ul className="ad-list">
            {planner.running.map((r) => (
              <li key={r.id}>
                <Badge tone={r.depth === 'deep' ? 'accent' : 'neutral'}>{r.depth}</Badge> {r.trip ?? 'Untitled trip'} {r.city ? `· ${cityName(r.city)}` : ''} · {r.who} · started {ago(r.startedAt)}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Live feed" hint="Newest first. Includes page views reported by the web app.">
        <RequestTable rows={data.recent} />
      </Section>
    </>
  );
}
