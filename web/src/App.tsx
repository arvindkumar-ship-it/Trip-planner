import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { match, navigate, useLocation } from './router';
import { SessionProvider, useSession, useSignedIn } from './session';
import { AppShell, MarketingShell } from './components/Shell';
import { WakingLoader } from './components/kit';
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
import { WakeGate } from './components/WakeGate';
import { Start } from './journey/Start';
import { Places } from './journey/Places';
// The map (MapLibre, about a megabyte) loads only on the pages that draw one.
const RoutesPage = lazy(() => import('./journey/Routes').then((module) => ({ default: module.RoutesPage })));
const SharedJourney = lazy(() => import('./journey/JourneyTab').then((module) => ({ default: module.SharedJourney })));

/** The composing flow has its own Lake Palace chrome, without the marketing header. */
const JOURNEY: Record<string, () => ReactNode> = {
  '/': () => <Start />,
  '/places': () => <Places />,
  '/plan/places': () => <Places />,
  '/plan/routes': () => (
    <Suspense fallback={<WakingLoader />}>
      <RoutesPage />
    </Suspense>
  ),
};

function Redirect({ to }: { to: string }) {
  useEffect(() => navigate(to, { replace: true }), [to]);
  return null;
}

/** New trips start in the composing flow; agencies keep the planner with client details. */
function NewTripEntry() {
  const session = useSignedIn();
  if (session.workspace.kind === 'agency') return <NewTrip />;
  return <Redirect to="/" />;
}

const MARKETING: Record<string, () => ReactNode> = {
  '/about': () => <Landing />,
  '/pricing': () => <Pricing />,
  '/agencies': () => <Agencies />,
  '/privacy': () => <Privacy />,
  '/terms': () => <Terms />,
  '/try': () => <Redirect to="/" />,
  '/try/single-city': () => <TryPlanner />,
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
    '/app/trips/new': () => <NewTripEntry />,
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
  if (state.status !== 'signed-in') return <WakingLoader />;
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

  // The start page and the legal pages need nothing from the server; every other page waits for it,
  // behind a gate that only appears when the server is asleep.
  const needsServer = !['/', '/privacy', '/terms', '/about'].includes(clean);
  const page = pageFor(clean);
  return needsServer ? <WakeGate>{page}</WakeGate> : <>{page}</>;
}

function pageFor(clean: string): ReactNode {
  if (clean === '/app' || clean.startsWith('/app/')) return <SignedInArea path={clean} />;
  const shared = match('/s/:token', clean);
  if (shared)
    return (
      <Suspense fallback={<WakingLoader />}>
        <SharedJourney token={shared.token!} fallback={<SharedTrip token={shared.token!} />} />
      </Suspense>
    );
  if (JOURNEY[clean]) return <>{JOURNEY[clean]!()}</>;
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
