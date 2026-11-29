import { useState } from 'react';
import { adminApi } from '../../../adminApi';
import { Badge, Loading, LoadError, useLoad } from '../../../components/kit';
import { Button } from '../../../components/ui';
import { PromptModal, Section, istDate, istStamp, n, useDebounced } from './common';

export function Workspaces() {
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const { state, reload } = useLoad(() => adminApi.workspaces(query), [query]);
  const [grant, setGrant] = useState<string | null>(null);
  return (
    <Section title="Workspaces" hint="Personal and agency workspaces. Suspending makes one read-only and stops its share links.">
      <div className="ad-filters"><input className="input" type="search" placeholder="Search by name or owner email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search workspaces" /></div>
      {state.status === 'loading' ? <Loading /> : state.status === 'failed' ? <LoadError error={state.error} onRetry={() => void reload()} /> : (
        <div className="table-wrap">
          <table className="table ad-table">
            <thead><tr><th>Workspace</th><th>Owner</th><th>Plan</th><th>Deep credits</th><th>People</th><th>Trips</th><th>Plans made</th><th>Created</th><th /></tr></thead>
            <tbody>
              {state.data.map((w) => (
                <tr key={w.id}>
                  <td>{w.name} <span className="meta">{w.kind}</span>{w.state === 'suspended' ? <> <Badge tone="warning">Suspended</Badge></> : null}</td>
                  <td>{w.ownerEmail}</td>
                  <td>{w.plan}{w.periodEnd ? <div className="meta">until {istDate(w.periodEnd)}</div> : null}</td>
                  <td>{w.deepCredits}</td>
                  <td>{w.members}</td>
                  <td>{w.trips}</td>
                  <td>{n(w.plans)}</td>
                  <td className="ad-nowrap">{istDate(w.createdAt)}</td>
                  <td className="ad-actions">
                    <Button size="sm" onClick={() => setGrant(w.id)}>Grant credits</Button>
                    <Button size="sm" variant={w.state === 'active' ? 'danger' : 'secondary'} onClick={() => { if (w.state === 'active' && !window.confirm(`Suspend ${w.name}? Members can read but not change anything, and share links stop working.`)) return; void adminApi.setWorkspaceState(w.id, w.state === 'active' ? 'suspended' : 'active').then(() => reload()); }}>
                      {w.state === 'active' ? 'Suspend' : 'Restore'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {grant ? <PromptModal title="Grant deep-plan credits" label="Credits to add (negative removes)" type="number" initial="5" required confirm="Apply" onClose={() => setGrant(null)} onSubmit={async (v) => { await adminApi.grantCredits(grant, Number(v)); void reload(); }} /> : null}
    </Section>
  );
}

export function Outbox() {
  const { state } = useLoad(adminApi.outbox);
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'failed') return <LoadError error={state.error} />;
  return (
    <section className="stack">
      <p className="notice notice--info">Mail is written here until an email provider drains this table. Links in these messages are live.</p>
      {state.data.map((mail) => (
        <article key={mail.id} className="panel rg-card mail">
          <p className="meta">{istStamp(mail.at)} · to {mail.to}</p>
          <h3>{mail.subject}</h3>
          <pre className="mail__body">{mail.body}</pre>
        </article>
      ))}
    </section>
  );
}
