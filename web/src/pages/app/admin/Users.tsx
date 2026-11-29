import { useState } from 'react';
import { adminApi, type UserDetailData } from '../../../adminApi';
import { Badge, Loading, LoadError, useAction, useLoad } from '../../../components/kit';
import { Button, Notice } from '../../../components/ui';
import { Link, navigate } from '../../../router';
import { Pager, PromptModal, RequestTable, Section, ago, cityName, istDate, istStamp, ms, n, rupees, useDebounced } from './common';

const FILTERS = [
  ['', 'Everyone'],
  ['new7d', 'Joined in 7 days'],
  ['active7d', 'Active in 7 days'],
  ['never-planned', 'Never made a plan'],
  ['paid', 'Paying'],
  ['unverified', 'Email not verified'],
  ['disabled', 'Disabled'],
] as const;

export function Users() {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(0);
  const query = useDebounced(q);
  const { state, reload } = useLoad(() => adminApi.users({ q: query, sort, filter, page }), [query, sort, filter, page]);
  return (
    <Section
      title="People"
      hint="Everyone who has an account: where they signed up from, when they were last here, what they did."
      actions={
        <a className="button button--secondary button--sm" href={adminApi.exportUrl('users')}>
          Export all (CSV)
        </a>
      }
    >
      <div className="ad-filters">
        <input className="input" type="search" placeholder="Search name, email, IP, city" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} aria-label="Search people" />
        <select className="input" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(0); }} aria-label="Filter">
          {FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select className="input" value={sort} onChange={(e) => { setSort(e.target.value); setPage(0); }} aria-label="Sort">
          <option value="newest">Newest first</option>
          <option value="seen">Last seen</option>
          <option value="plans">Most plans</option>
          <option value="trips">Most trips</option>
          <option value="spend">Highest spend</option>
        </select>
      </div>
      {state.status === 'loading' ? (
        <Loading />
      ) : state.status === 'failed' ? (
        <LoadError error={state.error} onRetry={() => void reload()} />
      ) : (
        <>
          <div className="table-wrap">
            <table className="table ad-table">
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Plan</th>
                  <th>Joined</th>
                  <th>Signed up from</th>
                  <th>Came via</th>
                  <th>Last seen</th>
                  <th>Trips</th>
                  <th>Plans</th>
                  <th>Paid</th>
                </tr>
              </thead>
              <tbody>
                {state.data.items.map((u) => (
                  <tr key={u.id} className={u.disabled ? 'ad-row--off' : ''}>
                    <td>
                      <Link to={`/app/admin/users/${u.id}`}>{u.name}</Link>
                      <div className="meta">{u.email}</div>
                      <div className="chip-row">
                        {u.disabled ? <Badge tone="warning">Disabled</Badge> : null}
                        {!u.verified ? <Badge tone="neutral">Unverified</Badge> : null}
                      </div>
                    </td>
                    <td>{u.plan}</td>
                    <td className="ad-nowrap">{istDate(u.createdAt)}</td>
                    <td>
                      {u.signupLocation ?? u.homeCity ?? '—'}
                      <div className="meta">{[u.signupIp, u.device].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td>{u.source}</td>
                    <td className="ad-nowrap">
                      {ago(u.lastSeenAt)}
                      <div className="meta">{[u.lastLocation, u.lastIp].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td>{u.trips}</td>
                    <td>{u.plans}</td>
                    <td>{u.spendPaise ? rupees(u.spendPaise) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} total={state.data.total} size={state.data.pageSize} onPage={setPage} />
        </>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------------------------------------ */

type Dialog = null | 'disable' | 'message' | { kind: 'credits' | 'plan'; workspaceId: string };

export function UserDetail({ id }: { id: string }) {
  const { state, reload } = useLoad(() => adminApi.user(id), [id]);
  const { busy, error, run } = useAction();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [flash, setFlash] = useState<string | null>(null);
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'failed') return <LoadError error={state.error} onRetry={() => void reload()} />;
  const d: UserDetailData = state.data;
  const u = d.user;
  const act = async (label: string, fn: () => Promise<unknown>) => {
    const done = await run(async () => {
      await fn();
      return true;
    });
    if (done) {
      setFlash(label);
      void reload();
    }
  };
  const confirmThen = (text: string, label: string, fn: () => Promise<unknown>) => window.confirm(text) && void act(label, fn);

  return (
    <>
      <p>
        <Link to="/app/admin/users">← All people</Link>
      </p>
      <section className="panel rg-card ad-section">
        <div className="ad-section__head">
          <div>
            <h2>{u.name}</h2>
            <p className="muted">{u.email}</p>
            <div className="chip-row">
              {u.disabled ? <Badge tone="warning">Disabled {u.disabledAt ? ago(u.disabledAt) : ''}{u.disabledReason ? ` · ${u.disabledReason}` : ''}</Badge> : <Badge tone="success">Active</Badge>}
              <Badge tone={u.verified ? 'success' : 'neutral'}>{u.verified ? 'Email verified' : 'Email not verified'}</Badge>
              {u.marketingOptIn ? <Badge tone="info">Accepts marketing mail</Badge> : null}
            </div>
          </div>
          <div className="ad-section__actions">
            {u.disabled ? (
              <Button variant="primary" loading={busy} onClick={() => void act('Access restored.', () => adminApi.enableUser(u.id))}>
                Restore access
              </Button>
            ) : (
              <Button variant="danger" onClick={() => setDialog('disable')}>
                Revoke access
              </Button>
            )}
            <Button loading={busy} onClick={() => confirmThen(`Sign ${u.name} out of every device?`, 'Signed out everywhere.', () => adminApi.revokeUserSessions(u.id))}>
              Sign out everywhere
            </Button>
            {!u.verified ? (
              <Button loading={busy} onClick={() => void act('Email marked verified.', () => adminApi.verifyEmail(u.id))}>
                Mark email verified
              </Button>
            ) : null}
            <Button loading={busy} onClick={() => void act('Password reset link sent (see Mail outbox).', () => adminApi.sendReset(u.id))}>
              Send reset link
            </Button>
            <Button onClick={() => setDialog('message')}>Send message</Button>
            <Link className="button button--secondary" to={`/app/admin/requests?userId=${u.id}`} onClick={() => navigate(`/app/admin/requests?userId=${u.id}`)}>
              All requests
            </Link>
          </div>
        </div>
        {flash ? <Notice tone="success">{flash}</Notice> : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
        <dl className="ad-facts">
          <div><dt>Joined</dt><dd>{istStamp(u.createdAt)}</dd></div>
          <div><dt>Signed up from</dt><dd>{u.signupLocation ?? '—'} {u.signupIp ? `· ${u.signupIp}` : ''}</dd></div>
          <div><dt>Signup device</dt><dd>{u.signupDevice}</dd></div>
          <div><dt>Came via</dt><dd>{u.source}</dd></div>
          <div><dt>Last seen</dt><dd>{u.lastSeenAt ? `${ago(u.lastSeenAt)} · ${[u.lastLocation, u.lastIp].filter(Boolean).join(' · ')}` : 'never'}</dd></div>
          <div><dt>Requests made</dt><dd>{n(d.stats.requests)} {d.stats.serverErrors ? `· ${d.stats.serverErrors} server errors` : ''}</dd></div>
          <div><dt>Phone</dt><dd>{u.phone ?? '—'}</dd></div>
          <div><dt>Home city</dt><dd>{u.homeCity ?? '—'}</dd></div>
        </dl>
      </section>

      <Section title="Workspaces and plan" hint="Grant credits or a plan without a payment, or suspend a workspace.">
        <div className="table-wrap">
          <table className="table ad-table">
            <thead>
              <tr><th>Workspace</th><th>Role</th><th>Plan</th><th>Deep credits</th><th>People</th><th>Trips</th><th /></tr>
            </thead>
            <tbody>
              {d.workspaces.map((w) => (
                <tr key={w.id}>
                  <td>{w.name} <span className="meta">{w.kind}</span>{w.state === 'suspended' ? <> <Badge tone="warning">Suspended</Badge></> : null}</td>
                  <td>{w.role}</td>
                  <td>{w.plan}{w.periodEnd ? <div className="meta">until {istDate(w.periodEnd)}</div> : null}</td>
                  <td>{w.deepCredits}</td>
                  <td>{w.members}</td>
                  <td>{w.trips}</td>
                  <td className="ad-actions">
                    <Button size="sm" onClick={() => setDialog({ kind: 'credits', workspaceId: w.id })}>Grant credits</Button>
                    <Button size="sm" onClick={() => setDialog({ kind: 'plan', workspaceId: w.id })}>Set plan</Button>
                    <Button size="sm" variant={w.state === 'active' ? 'danger' : 'secondary'} onClick={() => confirmThen(w.state === 'active' ? `Suspend ${w.name}? Members can read but not change anything, and share links stop working.` : `Restore ${w.name}?`, w.state === 'active' ? 'Workspace suspended.' : 'Workspace restored.', () => adminApi.setWorkspaceState(w.id, w.state === 'active' ? 'suspended' : 'active'))}>
                      {w.state === 'active' ? 'Suspend' : 'Restore'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <div className="ad-grid2">
        <Section title={`Signed-in devices (${d.sessions.length})`}>
          {d.sessions.length === 0 ? <p className="muted ad-empty">None.</p> : (
            <ul className="ad-list">
              {d.sessions.map((s) => (
                <li key={s.id}>
                  <strong>{s.device}</strong> · {s.ip ?? 'unknown IP'} · last active {ago(s.lastSeenAt)}
                  <Button size="sm" variant="tertiary" onClick={() => void act('Device signed out.', () => adminApi.revokeSession(s.id))}>Sign out</Button>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Network addresses used">
          {d.ips.length === 0 ? <p className="muted ad-empty">No requests yet.</p> : (
            <ul className="ad-list">
              {d.ips.map((ip) => <li key={ip.ip}><strong>{ip.ip}</strong> {ip.location ? `· ${ip.location}` : ''} · {n(ip.requests)} requests · {ago(ip.lastAt)}</li>)}
            </ul>
          )}
        </Section>
      </div>

      <Section title={`Trips (${d.trips.length})`}>
        {d.trips.length === 0 ? <p className="muted ad-empty">No trips yet.</p> : (
          <div className="table-wrap">
            <table className="table ad-table">
              <thead><tr><th>Trip</th><th>City</th><th>Days</th><th>Versions</th><th>Quality</th><th>Created</th></tr></thead>
              <tbody>
                {d.trips.map((t) => (
                  <tr key={t.id}>
                    <td>{t.title}{t.archived ? <> <Badge tone="neutral">Archived</Badge></> : null}<div className="meta">{t.workspace}</div></td>
                    <td>{cityName(t.cityId)}</td>
                    <td>{t.days} from {t.startDate}</td>
                    <td>{t.versions}</td>
                    <td>{t.summary ? `fit ${t.summary.averageFit ?? '—'} · on time ${t.summary.onTimePercent ?? '—'}% · ${t.summary.splits ?? 0} splits` : 'not planned'}</td>
                    <td className="ad-nowrap">{istDate(t.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="ad-grid2">
        <Section title="Plan runs">
          {d.runs.length === 0 ? <p className="muted ad-empty">None.</p> : (
            <ul className="ad-list">
              {d.runs.map((r) => <li key={r.id}><Badge tone={r.status === 'done' ? 'success' : r.status === 'running' ? 'info' : 'warning'}>{r.status}</Badge> {r.depth} · {r.trip ?? 'trip'} · {istStamp(r.at)}{r.elapsedMs !== null ? ` · ${ms(r.elapsedMs)}` : ''} <span className="meta">({r.source})</span></li>)}
            </ul>
          )}
        </Section>
        <Section title="Payments">
          {d.orders.length === 0 ? <p className="muted ad-empty">None.</p> : (
            <ul className="ad-list">
              {d.orders.map((o) => <li key={o.id}><Badge tone={o.status === 'paid' ? 'success' : 'neutral'}>{o.status}</Badge> {o.product} · {rupees(o.amountPaise)} · {o.gateway} · {istStamp(o.paidAt ?? o.createdAt)}</li>)}
            </ul>
          )}
        </Section>
        <Section title="API keys">
          {d.keys.length === 0 ? <p className="muted ad-empty">None.</p> : (
            <ul className="ad-list">
              {d.keys.map((k) => (
                <li key={k.id}>
                  <strong>{k.name}</strong> <code className="ad-code">rgk_{k.prefix}…</code> · {k.workspace} · {k.lastUsedAt ? `used ${ago(k.lastUsedAt)}` : 'never used'}
                  <Button size="sm" variant="danger" onClick={() => confirmThen(`Revoke key "${k.name}"? Anything using it stops working.`, 'API key revoked.', () => adminApi.revokeKey(k.id))}>Revoke</Button>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="What they use most">
          {d.topRoutes.length === 0 ? <p className="muted ad-empty">No requests yet.</p> : <ul className="ad-list">{d.topRoutes.map((r) => <li key={r.route}><code className="ad-code">{r.route}</code> · {n(r.requests)}</li>)}</ul>}
        </Section>
      </div>

      <Section title="Account activity" hint="Sign-ins, changes and admin actions on this account.">
        {d.activity.length === 0 ? <p className="muted ad-empty">Nothing yet.</p> : (
          <ul className="ad-list">
            {d.activity.map((a) => <li key={a.id}><code className="ad-code">{a.action}</code> · {istStamp(a.at)}{a.ip ? ` · ${a.ip}` : ''}</li>)}
          </ul>
        )}
      </Section>
      <Section title="Recent requests" hint="Last 100.">
        <RequestTable rows={d.requests} showUser={false} />
      </Section>

      {dialog === 'disable' ? (
        <PromptModal title={`Revoke access for ${u.name}?`} label="Reason (kept in the audit log)" confirm="Revoke access" tone="danger" onClose={() => setDialog(null)} onSubmit={async (reason) => { await adminApi.disableUser(u.id, reason); setFlash('Access revoked: signed out everywhere and API keys revoked.'); void reload(); }} />
      ) : null}
      {dialog === 'message' ? <MessageDialog onClose={() => setDialog(null)} onSend={async (subject, body) => { await adminApi.message(u.id, subject, body); setFlash('Message queued in the Mail outbox.'); }} /> : null}
      {dialog && typeof dialog === 'object' && dialog.kind === 'credits' ? (
        <PromptModal title="Grant deep-plan credits" label="Credits to add (negative removes)" type="number" initial="5" required confirm="Apply" onClose={() => setDialog(null)} onSubmit={async (value) => { await adminApi.grantCredits(dialog.workspaceId, Number(value)); setFlash('Credits updated.'); void reload(); }} />
      ) : null}
      {dialog && typeof dialog === 'object' && dialog.kind === 'plan' ? <PlanDialog onClose={() => setDialog(null)} onApply={async (plan, days) => { await adminApi.setPlan(dialog.workspaceId, plan, days); setFlash('Plan updated.'); void reload(); }} /> : null}
    </>
  );
}

function MessageDialog({ onClose, onSend }: { onClose: () => void; onSend: (subject: string, body: string) => Promise<unknown> }) {
  const [subject, setSubject] = useState('');
  return (
    <PromptModal title="Send a message" label="Message (a subject line goes first, then the text)" multiline required confirm="Send" onClose={onClose} onSubmit={(value) => {
      const [first = '', ...rest] = value.split('\n');
      return onSend(subject || first.slice(0, 120), rest.join('\n').trim() || first);
    }} />
  );
}

function PlanDialog({ onClose, onApply }: { onClose: () => void; onApply: (plan: string, days: number) => Promise<unknown> }) {
  const [plan, setPlan] = useState('yatri');
  const [days, setDays] = useState('30');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal rg-card" role="dialog" aria-modal="true" aria-label="Set plan">
        <div className="modal__head"><h2>Set plan without payment</h2><button type="button" className="modal__close" aria-label="Close" onClick={onClose}>×</button></div>
        <div className="modal__body ad-form">
          <label className="field__label">Plan
            <select className="input" value={plan} onChange={(e) => setPlan(e.target.value)}>
              <option value="free">Explorer (free)</option>
              <option value="yatri">Yatri</option>
              <option value="agency">Agency</option>
            </select>
          </label>
          {plan !== 'free' ? <label className="field__label">Days of access<input className="input" type="number" min={1} max={366} value={days} onChange={(e) => setDays(e.target.value)} /></label> : null}
          {error ? <p className="notice notice--error">{error}</p> : null}
        </div>
        <div className="modal__foot">
          <Button variant="tertiary" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={() => { setBusy(true); onApply(plan, Number(days) || 30).then(onClose, (e: Error) => { setError(e.message); setBusy(false); }); }}>Apply</Button>
        </div>
      </div>
    </div>
  );
}
