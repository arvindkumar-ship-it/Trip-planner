import { match, Link } from '../../router';
import { useDocumentTitle } from '../../router';
import { useSignedIn } from '../../session';
import { Notice } from '../../components/ui';
import { Access } from './admin/Access';
import { Audit } from './admin/Audit';
import { Live } from './admin/Live';
import { Overview } from './admin/Overview';
import { Requests } from './admin/Requests';
import { Revenue } from './admin/Revenue';
import { Traffic } from './admin/Traffic';
import { Trips } from './admin/Trips';
import { UserDetail, Users } from './admin/Users';
import { Outbox, Workspaces } from './admin/Workspaces';
import './admin/admin.css';

const TABS = [
  ['/app/admin', 'Live'],
  ['/app/admin/overview', 'Overview'],
  ['/app/admin/users', 'People'],
  ['/app/admin/trips', 'Trips'],
  ['/app/admin/traffic', 'Traffic'],
  ['/app/admin/requests', 'Requests'],
  ['/app/admin/revenue', 'Revenue'],
  ['/app/admin/access', 'Access'],
  ['/app/admin/audit', 'Audit'],
  ['/app/admin/workspaces', 'Workspaces'],
  ['/app/admin/outbox', 'Mail'],
] as const;

/** The operator's console: live activity, people, trips, traffic, revenue and the switches to grant or revoke access. */
export function Admin({ path }: { path: string }) {
  useDocumentTitle('Platform admin');
  const session = useSignedIn();
  if (!session.user.isPlatformAdmin) return <Notice tone="error">Not found.</Notice>;

  const user = match('/app/admin/users/:id', path);
  const active = user ? '/app/admin/users' : TABS.find(([to]) => to === path)?.[0] ?? '/app/admin';
  let page;
  if (user) page = <UserDetail key={user.id} id={user.id!} />;
  else if (path === '/app/admin') page = <Live />;
  else if (path === '/app/admin/overview') page = <Overview />;
  else if (path === '/app/admin/users') page = <Users />;
  else if (path === '/app/admin/trips') page = <Trips />;
  else if (path === '/app/admin/traffic') page = <Traffic />;
  else if (path === '/app/admin/requests') page = <Requests />;
  else if (path === '/app/admin/revenue') page = <Revenue />;
  else if (path === '/app/admin/access') page = <Access />;
  else if (path === '/app/admin/audit') page = <Audit />;
  else if (path === '/app/admin/workspaces') page = <Workspaces />;
  else if (path === '/app/admin/outbox') page = <Outbox />;
  else page = <Notice tone="error">Not found.</Notice>;

  return (
    <div className="page admin-console">
      <header className="app-heading">
        <div>
          <p className="eyebrow">Raahgir operations</p>
          <h1>Platform admin</h1>
        </div>
      </header>
      <nav className="ad-tabs" aria-label="Admin sections">
        {TABS.map(([to, label]) => (
          <Link key={to} to={to} className={`ad-tab ${active === to ? 'is-active' : ''}`} aria-current={active === to ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      {page}
    </div>
  );
}
