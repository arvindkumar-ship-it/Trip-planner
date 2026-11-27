import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useDocumentTitle } from '../../router';
import { useSignedIn } from '../../session';
import { Badge, Loading, LoadError, Stat, formatInr, formatWhen, useLoad } from '../../components/kit';
import { Button, Notice, Segmented } from '../../components/ui';

/** The operator's view: growth, revenue, usage, workspaces and the mail outbox. */
export function Admin() {
  useDocumentTitle('Platform admin');
  const session = useSignedIn();
  const [tab, setTab] = useState<'overview' | 'workspaces' | 'outbox'>('overview');
  if (!session.user.isPlatformAdmin) return <Notice tone="error">Not found.</Notice>;

  return (
    <div className="page">
      <header className="app-heading">
        <div>
          <p className="eyebrow">Raahgir operations</p>
          <h1>Platform admin</h1>
        </div>
        <Segmented
          label="Section"
          value={tab}
          options={[
            { value: 'overview', label: 'Overview' },
            { value: 'workspaces', label: 'Workspaces' },
            { value: 'outbox', label: 'Mail outbox' },
          ]}
          onChange={setTab}
        />
      </header>
      {tab === 'overview' ? <Overview /> : tab === 'workspaces' ? <Workspaces /> : <Outbox />}
    </div>
  );
}

function Overview() {
  const { state, reload } = useLoad(api.adminOverview);
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'failed') return <LoadError error={state.error} onRetry={() => void reload()} />;
  const o = state.data;
  const peak = Math.max(1, ...o.dailyPlans.map((d) => d.runs));
  return (
    <>
      <div className="stats-grid">
        <Stat label="Users" value={o.users.toLocaleString('en-IN')} hint={`+${o.newUsers30d} in 30 days`} />
        <Stat label="Workspaces" value={o.workspaces} hint={`${o.agencies} agencies`} />
        <Stat label="Revenue, 30 days" value={formatInr(o.revenue30dPaise)} hint={o.demoRevenue30dPaise ? `${formatInr(o.demoRevenue30dPaise)} demo, not counted` : 'Razorpay, captured'} />
        <Stat label="Plans, 30 days" value={o.plans30d.toLocaleString('en-IN')} hint={`${o.deepPlans30d} deep · ${o.trips} trips`} />
      </div>
      <section className="panel rg-card">
        <div className="panel__heading">
          <h2>Plans per day</h2>
          <p className="muted">Completed plan runs over the last 30 days.</p>
        </div>
        {o.dailyPlans.length === 0 ? (
          <p className="muted">No plans yet.</p>
        ) : (
          <div className="bars" role="img" aria-label="Plans per day">
            {o.dailyPlans.map((d) => (
              <div key={d.day} className="bars__col" title={`${d.day}: ${d.runs}`}>
                <span className="bars__bar" style={{ height: `${(d.runs / peak) * 100}%` }} />
                <span className="bars__label">{d.day.slice(8)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="panel rg-card">
        <div className="panel__heading">
          <h2>Active plan mix</h2>
        </div>
        <div className="chip-row">
          {o.planMix.map((p) => (
            <Badge key={p.plan} tone={p.plan === 'free' ? 'neutral' : 'accent'}>
              {p.plan}: {p.workspaces}
            </Badge>
          ))}
          <Badge tone="info">Consented feedback ratings: {o.feedbackConsented}</Badge>
        </div>
      </section>
    </>
  );
}

function Workspaces() {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query), 250);
    return () => window.clearTimeout(t);
  }, [query]);
  const { state, reload } = useLoad(() => api.adminWorkspaces(debounced), [debounced]);
  return (
    <section className="panel rg-card">
      <input className="input" type="search" aria-label="Search workspaces" placeholder="Search by name or owner email" value={query} onChange={(e) => setQuery(e.target.value)} />
      {state.status === 'loading' ? (
        <Loading />
      ) : state.status === 'failed' ? (
        <LoadError error={state.error} />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Workspace</th>
                <th scope="col">Owner</th>
                <th scope="col">Plan</th>
                <th scope="col">People</th>
                <th scope="col">Trips</th>
                <th scope="col">Created</th>
                <th scope="col">State</th>
              </tr>
            </thead>
            <tbody>
              {state.data.map((w) => (
                <tr key={w.id}>
                  <th scope="row">
                    {w.name} <span className="meta">{w.kind}</span>
                  </th>
                  <td>{w.ownerEmail}</td>
                  <td>{w.plan}</td>
                  <td>{w.members}</td>
                  <td>{w.trips}</td>
                  <td>{formatWhen(w.createdAt)}</td>
                  <td>
                    <Button
                      size="sm"
                      variant={w.state === 'active' ? 'danger' : 'secondary'}
                      onClick={() => {
                        if (w.state === 'active' && !window.confirm(`Suspend ${w.name}? Its members can read but not change anything, and share links stop working.`)) return;
                        void api.adminSetState(w.id, w.state === 'active' ? 'suspended' : 'active').then(() => reload());
                      }}
                    >
                      {w.state === 'active' ? 'Suspend' : 'Restore'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Outbox() {
  const { state } = useLoad(api.adminOutbox);
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'failed') return <LoadError error={state.error} />;
  return (
    <section className="stack">
      <Notice tone="info">Mail is written here until an email provider drains this table. Links in these messages are live.</Notice>
      {state.data.map((mail) => (
        <article key={mail.id} className="panel rg-card mail">
          <p className="meta">
            {formatWhen(mail.at, true)} · to {mail.to}
          </p>
          <h3>{mail.subject}</h3>
          <pre className="mail__body">{mail.body}</pre>
        </article>
      ))}
    </section>
  );
}
