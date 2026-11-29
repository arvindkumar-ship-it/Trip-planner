import { useEffect, useState } from 'react';
import { adminApi, type AuditData } from '../../../adminApi';
import { LoadError, Loading } from '../../../components/kit';
import { Button } from '../../../components/ui';
import { Section, istStamp } from './common';

const GROUPS = [
  ['', 'Everything'],
  ['admin.', 'Operator actions'],
  ['account.', 'Accounts and sign-ins'],
  ['trip.', 'Trips'],
  ['plan.', 'Plans'],
  ['api_key.', 'API keys'],
  ['subscription.', 'Plans and billing'],
  ['workspace.', 'Workspaces'],
  ['member.', 'Members'],
] as const;

export function Audit() {
  const [action, setAction] = useState('');
  const [items, setItems] = useState<AuditData['items']>([]);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const load = (before: number | null, append: boolean) => {
    setLoading(true);
    adminApi.audit({ before, action }).then(
      (page) => { setItems((c) => (append ? [...c, ...page.items] : page.items)); setNext(page.nextBefore); setError(null); setLoading(false); },
      (e: Error) => { setError(e); setLoading(false); },
    );
  };
  useEffect(() => load(null, false), [action]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Section title="Audit trail" hint="Every sensitive change on the platform, including everything operators do here." actions={<a className="button button--secondary button--sm" href={adminApi.exportUrl('audit', 24 * 90)}>Export 90 days (CSV)</a>}>
      <div className="ad-filters">
        <select className="input" value={action} onChange={(e) => setAction(e.target.value)} aria-label="Kind of event">
          {GROUPS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {error ? <LoadError error={error} /> : (
        <ol className="ad-audit">
          {items.map((a) => (
            <li key={a.id}>
              <div><code className="ad-code">{a.action}</code> <span className="muted">{istStamp(a.at)}</span></div>
              <div>{a.actor ? `${a.actor.name} (${a.actor.email})` : 'System'}{a.workspace ? ` · ${a.workspace}` : ''}{a.ip ? ` · ${a.ip}` : ''}{a.target ? ` · ${a.target}` : ''}</div>
              {a.meta ? <details><summary>Details</summary><pre className="mail__body">{JSON.stringify(a.meta, null, 2)}</pre></details> : null}
            </li>
          ))}
        </ol>
      )}
      {loading ? <Loading /> : null}
      {next ? <div className="ad-more"><Button onClick={() => load(next, true)}>Load older</Button></div> : null}
    </Section>
  );
}
