import { useState } from 'react';
import { adminApi } from '../../../adminApi';
import { Badge, Loading, LoadError, Stat, useLoad } from '../../../components/kit';
import { Segmented } from '../../../components/ui';
import { BarList, ColumnChart } from './charts';
import { Section, istDate, istStamp, n, rupees } from './common';

export function Revenue() {
  const [days, setDays] = useState(30);
  const { state, reload } = useLoad(() => adminApi.revenue(days), [days]);
  return (
    <>
      <Segmented label="Period" value={days} options={[{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }, { value: 365, label: '1 year' }]} onChange={setDays} />
      {state.status === 'loading' ? <Loading /> : state.status === 'failed' ? <LoadError error={state.error} onRetry={() => void reload()} /> : (
        <>
          <div className="stats-grid">
            <Stat label="Revenue" value={rupees(state.data.totals.paise)} hint="Razorpay, captured" />
            <Stat label="Paid orders" value={n(state.data.totals.paidOrders)} />
            <Stat label="Checkouts not completed" value={n(state.data.totals.abandoned)} />
            <Stat label="Active paid workspaces" value={n(state.data.subscribers.length)} />
            {state.data.totals.demoPaise ? <Stat label="Demo payments" value={rupees(state.data.totals.demoPaise)} hint="Not real money" /> : null}
          </div>
          <Section title="Revenue per day"><ColumnChart label="Revenue per day" points={state.data.series.map((s) => ({ label: istStamp(`${s.day}T06:00:00Z`).split(',')[0]!, full: istDate(`${s.day}T06:00:00Z`), value: s.paise }))} format={rupees} /></Section>
          <div className="ad-grid2">
            <Section title="By product"><BarList items={state.data.byProduct.map((p) => ({ label: p.product, value: p.paise, hint: `${p.orders} orders` }))} format={rupees} /></Section>
            <Section title="Active subscriptions" hint="Prepaid passes that have not expired.">
              {state.data.subscribers.length === 0 ? <p className="muted ad-empty">None.</p> : (
                <ul className="ad-list">{state.data.subscribers.map((s) => <li key={s.workspaceId}><strong>{s.workspace}</strong> · {s.plan}{s.interval ? ` (${s.interval}ly)` : ''} · {s.owner} · ends {istDate(s.periodEnd)}</li>)}</ul>
              )}
            </Section>
          </div>
          <Section title="Orders" actions={<a className="button button--secondary button--sm" href={adminApi.exportUrl('orders')}>Export (CSV)</a>}>
            <div className="table-wrap">
              <table className="table ad-table">
                <thead><tr><th>When</th><th>Customer</th><th>Workspace</th><th>Product</th><th>Amount</th><th>Gateway</th><th>Status</th><th>Payment ID</th></tr></thead>
                <tbody>
                  {state.data.orders.map((o) => (
                    <tr key={o.id}>
                      <td className="ad-nowrap">{istStamp(o.paidAt ?? o.createdAt)}</td>
                      <td>{o.user.name}<div className="meta">{o.user.email}</div></td>
                      <td>{o.workspace}</td>
                      <td>{o.product}</td>
                      <td>{rupees(o.amountPaise)}</td>
                      <td>{o.gateway}</td>
                      <td><Badge tone={o.status === 'paid' ? 'success' : 'neutral'}>{o.status === 'paid' ? 'paid' : 'not completed'}</Badge></td>
                      <td><code className="ad-code">{o.paymentId ?? '—'}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </>
      )}
    </>
  );
}
