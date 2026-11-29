import { useState } from 'react';
import { adminApi } from '../../../adminApi';
import { Badge, Loading, LoadError, useAction, useLoad } from '../../../components/kit';
import { Button, Notice } from '../../../components/ui';
import { PromptModal, Section, UserLink, ago, cityName, istDate, n } from './common';

/** Who can get in, and the switches to let them in or shut them out. */
export function Access() {
  const { state, reload } = useLoad(adminApi.access);
  const { busy, error, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'failed') return <LoadError error={state.error} onRetry={() => void reload()} />;
  const d = state.data;
  const act = async (message: string, fn: () => Promise<unknown>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    const ok = await run(async () => (await fn(), true));
    if (ok) {
      setFlash(message);
      void reload();
    }
  };
  return (
    <>
      {flash ? <Notice tone="success">{flash}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}

      <Section
        title={`Operators (${d.platformAdmins.length})`}
        hint="People who can open this console. Owner admins come from the RAAHGIR_ADMIN_EMAILS setting on the server and are the only ones who can add or remove others."
        actions={d.canManageAdmins ? <Button variant="primary" size="sm" onClick={() => setAdding(true)}>Give console access</Button> : null}
      >
        <ul className="ad-list">
          {d.platformAdmins.map((a) => (
            <li key={a.email}>
              <strong>{a.userId ? <UserLink id={a.userId}>{a.name}</UserLink> : a.name}</strong> · {a.email} · {a.root ? <Badge tone="accent">Owner admin</Badge> : <><Badge tone="info">Operator</Badge> added by {a.grantedBy} {a.grantedAt ? ago(a.grantedAt) : ''}</>}
              {!a.root && a.userId && d.canManageAdmins ? <Button size="sm" variant="danger" loading={busy} onClick={() => void act('Console access removed.', () => adminApi.revokeAdmin(a.userId!), `Remove console access for ${a.email}?`)}>Remove access</Button> : null}
            </li>
          ))}
        </ul>
      </Section>

      <Section title={`Disabled accounts (${d.disabled.length})`} hint="Cannot sign in. Their sessions and API keys were revoked.">
        {d.disabled.length === 0 ? <p className="muted ad-empty">No one is disabled.</p> : (
          <ul className="ad-list">
            {d.disabled.map((u) => (
              <li key={u.id}>
                <UserLink id={u.id}>{u.name}</UserLink> · {u.email} · {ago(u.disabledAt)}{u.reason ? ` · ${u.reason}` : ''}
                <Button size="sm" loading={busy} onClick={() => void act('Access restored.', () => adminApi.enableUser(u.id))}>Restore access</Button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {d.suspended.length ? (
        <Section title={`Suspended workspaces (${d.suspended.length})`}>
          <ul className="ad-list">
            {d.suspended.map((w) => (
              <li key={w.id}>{w.name} · {w.owner}<Button size="sm" loading={busy} onClick={() => void act('Workspace restored.', () => adminApi.setWorkspaceState(w.id, 'active'))}>Restore</Button></li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title={`Signed-in devices (${d.sessions.length})`} hint="Every live session across the platform, most recently active first.">
        <div className="table-wrap">
          <table className="table ad-table">
            <thead><tr><th>Person</th><th>Device</th><th>IP</th><th>Signed in</th><th>Last active</th><th /></tr></thead>
            <tbody>
              {d.sessions.map((s) => (
                <tr key={s.id}>
                  <td><UserLink id={s.userId}>{s.name}</UserLink><div className="meta">{s.email}</div></td>
                  <td>{s.device}</td>
                  <td>{s.ip ?? '—'}</td>
                  <td className="ad-nowrap">{istDate(s.createdAt)}</td>
                  <td className="ad-nowrap">{ago(s.lastSeenAt)}</td>
                  <td><Button size="sm" variant="danger" loading={busy} onClick={() => void act('Device signed out.', () => adminApi.revokeSession(s.id))}>Sign out</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title={`API keys (${d.keys.length})`} hint="Agency keys that can plan trips through the public API.">
        {d.keys.length === 0 ? <p className="muted ad-empty">No active keys.</p> : (
          <div className="table-wrap">
            <table className="table ad-table">
              <thead><tr><th>Key</th><th>Workspace</th><th>Created by</th><th>Last used</th><th /></tr></thead>
              <tbody>
                {d.keys.map((k) => (
                  <tr key={k.id}>
                    <td>{k.name}<div className="meta"><code className="ad-code">rgk_{k.prefix}…</code></div></td>
                    <td>{k.workspace}</td>
                    <td>{k.creator}<div className="meta">{k.creatorEmail}</div></td>
                    <td>{k.lastUsedAt ? ago(k.lastUsedAt) : 'never'}</td>
                    <td><Button size="sm" variant="danger" loading={busy} onClick={() => void act('API key revoked.', () => adminApi.revokeKey(k.id), `Revoke "${k.name}"? Anything using it stops working.`)}>Revoke</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title={`Public share links (${d.shares.length})`} hint="Anyone with the link can see the itinerary. Most viewed first.">
        {d.shares.length === 0 ? <p className="muted ad-empty">No live links.</p> : (
          <div className="table-wrap">
            <table className="table ad-table">
              <thead><tr><th>Trip</th><th>Shared by</th><th>Views</th><th>Created</th><th>Expires</th><th /></tr></thead>
              <tbody>
                {d.shares.map((s) => (
                  <tr key={s.id}>
                    <td>{s.trip}<div className="meta">{cityName(s.cityId)}</div></td>
                    <td>{s.creator}<div className="meta">{s.creatorEmail}</div></td>
                    <td>{n(s.views)}</td>
                    <td className="ad-nowrap">{istDate(s.createdAt)}</td>
                    <td className="ad-nowrap">{s.expiresAt ? istDate(s.expiresAt) : 'never'}</td>
                    <td><Button size="sm" variant="danger" loading={busy} onClick={() => void act('Share link revoked.', () => adminApi.revokeShare(s.id), 'Revoke this link? It stops working immediately.')}>Revoke</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title={`Pending invitations (${d.invitations.length})`}>
        {d.invitations.length === 0 ? <p className="muted ad-empty">None.</p> : (
          <ul className="ad-list">
            {d.invitations.map((i) => (
              <li key={i.id}>{i.email} as {i.role} to <strong>{i.workspace}</strong> · invited by {i.invitedBy} · expires {istDate(i.expiresAt)}<Button size="sm" variant="danger" loading={busy} onClick={() => void act('Invitation revoked.', () => adminApi.revokeInvitation(i.id))}>Revoke</Button></li>
            ))}
          </ul>
        )}
      </Section>

      {adding ? (
        <PromptModal title="Give console access" label="Email of an existing account" required confirm="Give access" onClose={() => setAdding(false)} onSubmit={async (email) => { await adminApi.grantAdmin(email); setFlash(`${email} can now open the console.`); void reload(); }} />
      ) : null}
    </>
  );
}
