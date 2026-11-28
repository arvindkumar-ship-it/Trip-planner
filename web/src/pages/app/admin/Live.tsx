import { useState } from 'react';
import { adminApi } from '../../../adminApi';
import { Badge, Loading, LoadError, Stat } from '../../../components/kit';
import { Button } from '../../../components/ui';
import { ColumnChart, LiveDot } from './charts';
import { RequestTable, Section, UserLink, ago, cityName, istTime, ms, n, rupees, usePoll, where } from './common';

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
        <Stat label="Requests / minute" value={n(data.rpm)} hint={`${n(lastHour.requests)} in the last hour`} />
        <Stat label="Server errors, last hour" value={n(lastHour.serverErrors)} hint={`${lastHour.errorRate}% of requests`} />
        <Stat label="Response time" value={ms(lastHour.avgMs)} hint={`p95 ${ms(lastHour.p95Ms)} · last hour`} />
        <Stat label="Planner" value={`${planner.busy}/${planner.workers} busy`} hint={`${planner.queued} queued (max ${planner.maxQueue})`} />
      </div>

      <Section title="Requests per minute" hint="Last 60 minutes. Red is server errors.">
        <ColumnChart label="Requests per minute" points={data.series.map((s) => ({ label: istTime(s.at), value: s.requests, extra: s.errors }))} />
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

      <Section title={`Online now (${online.list.length})`} hint="Signed-in people with activity in the last 5 minutes.">
        {online.list.length === 0 ? (
          <p className="muted ad-empty">Nobody signed in right now.</p>
        ) : (
          <div className="table-wrap">
            <table className="table ad-table">
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Where from</th>
                  <th>Device</th>
                  <th>Last action</th>
                  <th>Hits (5 min)</th>
                  <th>Seen</th>
                </tr>
              </thead>
              <tbody>
                {online.list.map((p) => (
                  <tr key={p.userId}>
                    <td>
                      <UserLink id={p.userId}>{p.name}</UserLink>
                      <div className="meta">{p.email}</div>
                    </td>
                    <td>{where(p.city, p.country, p.ip)}</td>
                    <td>{p.device}</td>
                    <td>
                      <code className="ad-code">{p.lastRoute}</code>
                    </td>
                    <td>{p.hits}</td>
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
