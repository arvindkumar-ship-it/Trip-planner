import { useState } from 'react';
import { adminApi } from '../../../adminApi';
import { Badge, Loading, LoadError, useLoad } from '../../../components/kit';
import { Link } from '../../../router';
import { BarList } from './charts';
import { Pager, Section, cityName, istDate, n, useDebounced } from './common';

export function Trips() {
  const [q, setQ] = useState('');
  const [cityId, setCityId] = useState('');
  const [page, setPage] = useState(0);
  const query = useDebounced(q);
  const { state, reload } = useLoad(() => adminApi.trips({ q: query, cityId, page }), [query, cityId, page]);
  return (
    <>
      {state.status === 'ready' ? (
        <Section title="Trips by city" hint="All trips ever created. Click a city to filter.">
          <BarList items={state.data.byCity.map((c) => ({ label: cityName(c.cityId), value: c.trips }))} />
          <div className="chip-row">
            <button type="button" className={`ad-chip ${cityId === '' ? 'is-on' : ''}`} onClick={() => { setCityId(''); setPage(0); }}>All cities</button>
            {state.data.byCity.map((c) => <button key={c.cityId} type="button" className={`ad-chip ${cityId === c.cityId ? 'is-on' : ''}`} onClick={() => { setCityId(c.cityId); setPage(0); }}>{cityName(c.cityId)}</button>)}
          </div>
        </Section>
      ) : null}
      <Section title="All trips" hint="Every itinerary on the platform, with who made it and how the plan scored." actions={<a className="button button--secondary button--sm" href={adminApi.exportUrl('trips')}>Export (CSV)</a>}>
        <div className="ad-filters">
          <input className="input" type="search" placeholder="Search trip, client, owner" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} aria-label="Search trips" />
        </div>
        {state.status === 'loading' ? <Loading /> : state.status === 'failed' ? <LoadError error={state.error} onRetry={() => void reload()} /> : (
          <>
            <div className="table-wrap">
              <table className="table ad-table">
                <thead><tr><th>Trip</th><th>Owner</th><th>City</th><th>Dates</th><th>Versions</th><th>Plan quality</th><th>Shared</th><th>Feedback</th><th>Created</th></tr></thead>
                <tbody>
                  {state.data.items.map((t) => (
                    <tr key={t.id}>
                      <td>{t.title}{t.clientName ? <div className="meta">for {t.clientName}</div> : null}{t.archived ? <Badge tone="neutral">Archived</Badge> : null}</td>
                      <td><Link to={`/app/admin/users/${t.owner.id}`}>{t.owner.name}</Link><div className="meta">{t.workspace} · {t.workspaceKind}</div></td>
                      <td>{cityName(t.cityId)}</td>
                      <td>{t.days} day{t.days === 1 ? '' : 's'} from {t.startDate}</td>
                      <td>{t.versions}{t.summary?.depth === 'deep' ? <> <Badge tone="accent">deep</Badge></> : null}</td>
                      <td>{t.summary ? <>fit {t.summary.averageFit ?? '—'} (lowest {t.summary.lowestFit ?? '—'})<div className="meta">on time {t.summary.onTimePercent ?? '—'}% · {t.summary.splits ?? 0} splits · {t.summary.stops ?? 0} stops</div></> : <span className="muted">not planned</span>}</td>
                      <td>{t.shares ? `${t.shares} link${t.shares === 1 ? '' : 's'} · ${n(t.shareViews)} views` : '—'}</td>
                      <td>{t.feedback || '—'}</td>
                      <td className="ad-nowrap">{istDate(t.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} total={state.data.total} size={state.data.pageSize} onPage={setPage} />
          </>
        )}
      </Section>
    </>
  );
}
