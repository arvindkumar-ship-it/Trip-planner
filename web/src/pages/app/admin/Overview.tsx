import { useState } from 'react';
import { navigate } from '../../../router';
import { adminApi } from '../../../adminApi';
import { Badge, Loading, LoadError, Stat, useLoad } from '../../../components/kit';
import { Segmented } from '../../../components/ui';
import { BarList, ColumnChart, Delta, Funnel } from './charts';
import { Section, cityName, istDate, n, pct, rupees } from './common';

export function Overview() {
  const [days, setDays] = useState(30);
  const { state, reload } = useLoad(() => adminApi.overview(days), [days]);
  return (
    <>
      <Segmented label="Period" value={days} options={[{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }, { value: 365, label: '1 year' }]} onChange={setDays} />
      {state.status === 'loading' ? <Loading /> : state.status === 'failed' ? <LoadError error={state.error} onRetry={() => void reload()} /> : <Body d={state.data} />}
    </>
  );
}

/** 2026-12-22 as 22 Dec */
const dayLabel = (day: string) => new Date(`${day}T06:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function Body({ d }: { d: Awaited<ReturnType<typeof adminApi.overview>> }) {
  const points = (series: Array<{ day: string; value: number }>) => series.map((p) => ({ label: dayLabel(p.day), full: istDate(`${p.day}T06:00:00Z`), value: p.value }));
  /** A click on a day opens that day in Traffic, hour by hour. */
  const open = (series: Array<{ day: string }>) => ({ onPick: (i: number) => navigate(`/app/admin/traffic?day=${series[i]!.day}`), pickHint: 'Click a day to see it hour by hour.' });
  return (
    <>
      <div className="stats-grid">
        <Stat label="Visitors" value={n(d.kpi.visitors.now)} hint={<Delta {...d.kpi.visitors} />} />
        <Stat label="Sign-ups" value={n(d.kpi.signups.now)} hint={<Delta {...d.kpi.signups} />} />
        <Stat label="Plans made" value={n(d.kpi.plans.now)} hint={<Delta {...d.kpi.plans} />} />
        <Stat label="Revenue" value={rupees(d.kpi.revenuePaise.now)} hint={<Delta {...d.kpi.revenuePaise} />} />
      </div>

      <div className="ad-grid2">
        <Section title="Visitors per day" hint="People who opened any page (IST days).">
          <ColumnChart label="Visitors per day" points={points(d.series.visitors)} {...open(d.series.visitors)} />
        </Section>
        <Section title="Sign-ups per day">
          <ColumnChart label="Sign-ups per day" points={points(d.series.signups)} {...open(d.series.signups)} />
        </Section>
        <Section title="Plans per day" hint="Completed plan runs.">
          <ColumnChart label="Plans per day" points={points(d.series.plans)} {...open(d.series.plans)} />
        </Section>
        <Section title="Revenue per day" hint="Razorpay, captured. Demo payments excluded.">
          <ColumnChart label="Revenue per day" points={points(d.series.revenuePaise)} format={rupees} />
        </Section>
      </div>

      <div className="ad-grid2">
        <Section title="Funnel" hint="Distinct people and workspaces in this period.">
          <Funnel
            steps={[
              { label: 'visited the site', value: d.funnel.visitors },
              { label: 'created an account', value: d.funnel.signups },
              { label: 'made at least one plan', value: d.funnel.planned },
              { label: 'paid', value: d.funnel.paid },
            ]}
          />
          <p className="muted">Visitor → account: {pct(d.funnel.signups, d.funnel.visitors)} · account → plan: {pct(d.funnel.planned, d.funnel.signups)} · plan → paid: {pct(d.funnel.paid, d.funnel.planned)}</p>
        </Section>
        <Section title="Where trips are planned" hint="Trips created in this period, by city.">
          <BarList items={d.cities.map((c) => ({ label: cityName(c.cityId), value: c.trips, hint: `${c.planned} planned · ${c.avgDays} days avg` }))} />
        </Section>
      </div>

      <Section title="Platform totals">
        <div className="ad-tiles">
          {[
            ['Accounts', n(d.totals.users)],
            ['Disabled', n(d.totals.disabledUsers)],
            ['Email not verified', n(d.totals.unverified)],
            ['Workspaces', `${n(d.totals.workspaces)} (${d.totals.agencies} agencies)`],
            ['Suspended workspaces', n(d.totals.suspendedWorkspaces)],
            ['Trips', n(d.totals.trips)],
            ['Plans made, ever', n(d.totals.planRuns)],
            ['Active API keys', n(d.totals.activeKeys)],
            ['Live share links', n(d.totals.activeShares)],
            ['Revenue, ever', rupees(d.totals.revenuePaise)],
            ['Demo revenue (not real)', rupees(d.totals.demoRevenuePaise)],
            ['Feedback allowed for model use', n(d.totals.feedbackConsented)],
          ].map(([label, value]) => (
            <div key={label} className="ad-tile">
              <span className="muted">{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      </Section>

      <div className="ad-grid2">
        <Section title="Active plans">
          <div className="chip-row">
            {d.planMix.map((p) => (
              <Badge key={p.plan} tone={p.plan === 'free' ? 'neutral' : 'accent'}>
                {p.plan}: {p.workspaces}
              </Badge>
            ))}
          </div>
        </Section>
        <Section title="Planning load" hint="This period.">
          <div className="chip-row">
            {d.depthMix.map((m) => (
              <Badge key={m.depth} tone="info">
                {m.depth}: {n(m.runs)}
              </Badge>
            ))}
            <Badge tone="neutral">avg {(d.planTime.avgMs / 1000).toFixed(1)} s</Badge>
            <Badge tone="neutral">slowest {(d.planTime.maxMs / 1000).toFixed(1)} s</Badge>
          </div>
        </Section>
      </div>
    </>
  );
}
