import { useEffect, useState } from 'react';
import { useLocation } from '../../../router';
import { adminApi, type RequestRow } from '../../../adminApi';
import { LoadError } from '../../../components/kit';
import { Button } from '../../../components/ui';
import { Loading } from '../../../components/kit';
import { RequestTable, Section, useDebounced } from './common';

/** Every request, filterable: by person, endpoint, IP, errors. */
export function Requests() {
  const initialUser = new URLSearchParams(window.location.search).get('userId') ?? '';
  const [userId, setUserId] = useState(initialUser);
  const [visitorId, setVisitorId] = useState(new URLSearchParams(window.location.search).get('visitorId') ?? '');
  // Clicking a visitor in the table below changes the address, not the page.
  const linked = useLocation().search.get('visitorId') ?? '';
  useEffect(() => setVisitorId(linked), [linked]);
  const [route, setRoute] = useState('');
  const [ip, setIp] = useState('');
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');
  const [internal, setInternal] = useState(false);
  const filters = useDebounced({ userId, visitorId, route, ip, status, kind, internal });
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const load = (before: number | null, append: boolean) => {
    setLoading(true);
    adminApi.requests({ ...filters, before }).then(
      (page) => {
        setRows((current) => (append ? [...current, ...page.items] : page.items));
        setNext(page.nextBefore);
        setError(null);
        setLoading(false);
      },
      (e: Error) => {
        setError(e);
        setLoading(false);
      },
    );
  };
  useEffect(() => load(null, false), [filters.userId, filters.visitorId, filters.route, filters.ip, filters.status, filters.kind, filters.internal]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Section
      title="Request explorer"
      hint="Newest first. Times in IST, to the millisecond. Filter by person, visitor, endpoint, IP address or errors."
      actions={
        <>
          <a className="button button--secondary button--sm" href={adminApi.exportUrl('requests', 24 * 7)}>
            Export last 7 days (CSV)
          </a>
          <Button size="sm" onClick={() => load(null, false)}>
            Refresh
          </Button>
        </>
      }
    >
      <div className="ad-filters">
        <input className="input" placeholder="Person ID (usr_…)" value={userId} onChange={(e) => setUserId(e.target.value)} />
        <input className="input" placeholder="Visitor ID (vis_…)" value={visitorId} onChange={(e) => setVisitorId(e.target.value.trim())} />
        <input className="input" placeholder="Endpoint or page contains…" value={route} onChange={(e) => setRoute(e.target.value)} />
        <input className="input" placeholder="IP address" value={ip} onChange={(e) => setIp(e.target.value)} />
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">All statuses</option>
          <option value="errors">Errors (4xx and 5xx)</option>
          <option value="server">Server errors (5xx)</option>
        </select>
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind">
          <option value="">API calls and page views</option>
          <option value="api">API calls only</option>
          <option value="page">Page views only</option>
        </select>
        <label className="ad-check">
          <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Include this console
        </label>
      </div>
      {error ? <LoadError error={error} /> : <RequestTable rows={rows} />}
      {loading ? <Loading /> : null}
      {next ? (
        <div className="ad-more">
          <Button onClick={() => load(next, true)}>Load older</Button>
        </div>
      ) : null}
    </Section>
  );
}
