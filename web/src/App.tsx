import { useEffect, type ReactNode } from 'react';
import { match, navigate, useLocation } from './router';
import { SessionProvider, useSession } from './session';
import { AppShell, MarketingShell } from './components/Shell';
import { Loading } from './components/kit';
import { Landing } from './pages/marketing/Landing';
import { Pricing } from './pages/marketing/Pricing';
import { Agencies, NotFound, Privacy, Terms } from './pages/marketing/Info';
import { AcceptInvite, ForgotPassword, GoogleDone, Login, ResetPassword, Signup, VerifyEmail } from './pages/auth/AuthPages';
import { TryPlanner } from './pages/Planner';
import { SharedTrip } from './pages/Shared';
import { Dashboard } from './pages/app/Dashboard';
import { NewTrip, TripPage, TripsList } from './pages/app/TripsPages';
import { Family } from './pages/app/Family';
import { ApiKeys, AuditLog, Profile, Security, WorkspaceSettings } from './pages/app/Settings';
import { Billing } from './pages/app/Billing';
import { Admin } from './pages/app/Admin';
import { api } from './api';

const MARKETING: Record<string, () => ReactNode> = {
  '/': () => <Landing />,
  '/pricing': () => <Pricing />,
  '/agencies': () => <Agencies />,
  '/privacy': () => <Privacy />,
  '/terms': () => <Terms />,
  '/try': () => <TryPlanner />,
};

const AUTH: Record<string, () => ReactNode> = {
  '/login': () => <Login />,
  '/signup': () => <Signup />,
  '/forgot-password': () => <ForgotPassword />,
  '/reset-password': () => <ResetPassword />,
  '/verify-email': () => <VerifyEmail />,
  '/invite': () => <AcceptInvite />,
  '/auth/google/done': () => <GoogleDone />,
};

function appPage(path: string): ReactNode | null {
  const fixed: Record<string, () => ReactNode> = {
    '/app': () => <Dashboard />,
    '/app/trips': () => <TripsList />,
    '/app/trips/new': () => <NewTrip />,
    '/app/family': () => <Family />,
    '/app/profile': () => <Profile />,
    '/app/settings/security': () => <Security />,
    '/app/settings/workspace': () => <WorkspaceSettings />,
    '/app/settings/billing': () => <Billing />,
    '/app/settings/api': () => <ApiKeys />,
    '/app/settings/audit': () => <AuditLog />,
  };
  const clean = path.replace(/\/$/, '') || '/';
  if (fixed[clean]) return fixed[clean]!();
  if (clean === '/app/admin' || clean.startsWith('/app/admin/')) return <Admin path={clean} />;
  const trip = match('/app/trips/:id', clean);
  if (trip) return <TripPage key={trip.id} id={trip.id!} />;
  return null;
}

function SignedInArea({ path }: { path: string }) {
  const { state } = useSession();
  useEffect(() => {
    if (state.status === 'anonymous') navigate(`/login?next=${encodeURIComponent(path + window.location.search)}`, { replace: true });
  }, [state.status, path]);
  if (state.status !== 'signed-in') return <div className="content"><Loading /></div>;
  const page = appPage(path);
  return <AppShell>{page ?? <NotFound />}</AppShell>;
}

let firstPageView = true;

function Routes() {
  const { path } = useLocation();
  const clean = path.replace(/\/$/, '') || '/';

  // Report each page view once; the outside referrer only on the first, since later ones are in-app moves.
  useEffect(() => {
    if (clean.startsWith('/app/admin')) return;
    const shown = clean.replace(/^\/s\/.+/, '/s/:token').replace(/^\/app\/trips\/(?!new$).+/, '/app/trips/:id');
    void api.track(shown, firstPageView ? document.referrer : '');
    firstPageView = false;
  }, [clean]);

  if (clean === '/app' || clean.startsWith('/app/')) return <SignedInArea path={clean} />;
  const shared = match('/s/:token', clean);
  if (shared) return <SharedTrip token={shared.token!} />;
  if (AUTH[clean]) return <>{AUTH[clean]!()}</>;
  return <MarketingShell>{MARKETING[clean]?.() ?? <NotFound />}</MarketingShell>;
}

export function App() {
  return (
    <SessionProvider>
      <Routes />
    </SessionProvider>
  );
}
