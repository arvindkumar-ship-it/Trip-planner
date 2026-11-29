import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../api';
import { Link, navigate, useLocation } from '../router';
import { hasRole, useSession, useSignedIn, wasSignedIn } from '../session';
import { Avatar, Badge } from './kit';

/**
 * The mark: an enamelled medallion, hirmichi with a gold rim, holding a route
 * with three stops that parts and meets again at the end, like a split family.
 */
export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="logo-mark">
      <circle cx="16" cy="16" r="15.2" fill="#e6c36f" stroke="#86611d" strokeWidth="0.8" />
      <circle cx="16" cy="16" r="13" fill="#9b2f1f" />
      <circle cx="16" cy="16" r="11.6" fill="none" stroke="#e6c36f" strokeWidth="0.5" strokeDasharray="0.6 1.4" />
      <path d="M7.5 19.5 C11 19.5 11 11 16 11 S21 19.5 24.5 19.5" fill="none" stroke="#fbf3e2" strokeWidth="1.8" strokeLinecap="round" strokeDasharray="0.1 3.2" />
      <path d="M7.5 19.5 C12 19.5 13 16 16 16 S20 19.5 24.5 19.5" fill="none" stroke="#e6c36f" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="7.5" cy="19.5" r="2.1" fill="#fbf3e2" />
      <circle cx="24.5" cy="19.5" r="2.1" fill="#fbf3e2" />
      <circle cx="16" cy="11" r="1.6" fill="#d9a12b" />
      <path d="M16 3.2 l1.2 1.6 -1.2 1.6 -1.2 -1.6z" fill="#e6c36f" />
    </svg>
  );
}

function Wordmark({ to }: { to: string }) {
  return (
    <Link to={to} className="brand" aria-label="Raahgir home">
      <Logo />
      <span className="wordmark">
        Raahgir <span className="wordmark__hindi" lang="hi">राहगीर</span>
      </span>
    </Link>
  );
}

/* ==========================================================================================
 * Marketing pages: landing, pricing, agencies, legal
 * ======================================================================================== */

/** Small avatar in the header corner; opens a dropdown with the account shortcuts. */
function ProfileMenu() {
  const { session, signOut } = useSession();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    const esc = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  if (!session) return null;
  const go = (to: string) => {
    setOpen(false);
    navigate(to);
  };
  return (
    <div className="profile-menu" ref={box}>
      <button type="button" className="profile-menu__trigger" aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" onClick={() => setOpen(!open)}>
        <Avatar name={session.user.name} size={36} />
      </button>
      {open ? (
        <div className="profile-menu__panel" role="menu">
          <div className="profile-menu__who">
            <strong>{session.user.name}</strong>
            <span className="meta">{session.user.email}</span>
          </div>
          <button type="button" role="menuitem" onClick={() => go('/app')}>Dashboard</button>
          <button type="button" role="menuitem" onClick={() => go('/app/profile')}>Profile</button>
          <button type="button" role="menuitem" onClick={() => go('/app/settings/billing')}>Plan &amp; billing</button>
          <button
            type="button"
            role="menuitem"
            className="profile-menu__out"
            onClick={() =>
              void signOut().then(() => {
                setOpen(false);
                navigate('/');
              })
            }
          >
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function MarketingShell({ children }: { children: ReactNode }) {
  const { session, state } = useSession();
  const [open, setOpen] = useState(false);
  const { path } = useLocation();
  const nav = [
    { to: '/#how', label: 'How it works' },
    { to: '/pricing', label: 'Pricing' },
    { to: '/agencies', label: 'For agencies' },
    { to: '/try', label: 'Try a plan' },
  ];

  return (
    <div className="shell">
      <header className="site-header">
        <div className="site-header__inner">
          <Wordmark to="/" />
          <button type="button" className="site-header__toggle button button--secondary button--sm" aria-expanded={open} aria-controls="site-nav" onClick={() => setOpen(!open)}>
            Menu
          </button>
          <nav id="site-nav" className={`site-nav${open ? ' site-nav--open' : ''}`} aria-label="Main">
            {nav.map((item) => (
              <Link key={item.to} to={item.to} className="site-nav__link" aria-current={path === item.to ? 'page' : undefined} onClick={() => setOpen(false)}>
                {item.label}
              </Link>
            ))}
            <span className="site-nav__spacer" />
            {state.status === 'loading' ? (
              wasSignedIn() ? (
                <Link to="/app" className="button button--primary button--sm">
                  Open your trips
                </Link>
              ) : (
                <span className="button button--secondary button--sm site-nav__pending" aria-busy="true">
                  <span className="button__spinner" aria-hidden="true" /> Loading
                </span>
              )
            ) : session ? (
              <>
                <Link to="/app" className="button button--primary button--sm">
                  Open your trips
                </Link>
                <ProfileMenu />
              </>
            ) : (
              <>
                <Link to="/login" className="site-nav__link">
                  Sign in
                </Link>
                <Link to="/signup" className="button button--primary button--sm">
                  Start free
                </Link>
              </>
            )}
          </nav>
        </div>
        <div className="print-band" aria-hidden="true" />
      </header>
      <main className="marketing-main">{children}</main>
      <SiteFooter />
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="rg-footer site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__brand">
          <Wordmark to="/" />
          <p className="muted">One plan that works for every person in your family, every hour of the trip. Made in Bareilly, for families across India.</p>
        </div>
        <div>
          <h3>Product</h3>
          <Link to="/#how">How it works</Link>
          <Link to="/pricing">Pricing</Link>
          <Link to="/try">Try without an account</Link>
          <Link to="/agencies">For travel agents</Link>
        </div>
        <div>
          <h3>Account</h3>
          <Link to="/signup">Create account</Link>
          <Link to="/login">Sign in</Link>
          <Link to="/forgot-password">Forgot password</Link>
        </div>
        <div>
          <h3>Company</h3>
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
          <a href="mailto:hello@raahgir.in">hello@raahgir.in</a>
        </div>
      </div>
      <p className="site-footer__legal">
        © {new Date().getFullYear()} Raahgir <span lang="hi">राहगीर</span>. Prices in INR, inclusive of GST. Sample city data is approximate; check timings before you travel.
      </p>
    </footer>
  );
}

/* ==========================================================================================
 * The signed-in app: sidebar, workspace switcher, plan and usage at a glance
 * ======================================================================================== */

interface NavItem {
  to: string;
  label: string;
  match: (path: string) => boolean;
  show?: boolean;
}

export function AppShell({ children }: { children: ReactNode }) {
  const session = useSignedIn();
  const { set, signOut } = useSession();
  const { path } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const admin = hasRole(session, 'admin');

  const main: NavItem[] = [
    { to: '/app', label: 'Dashboard', match: (p) => p === '/app' },
    { to: '/app/trips/new', label: 'Plan a trip', match: (p) => p === '/app/trips/new' },
    { to: '/app/trips', label: session.workspace.kind === 'agency' ? 'Client trips' : 'All trips', match: (p) => p === '/app/trips' || (p.startsWith('/app/trips/') && p !== '/app/trips/new') },
    { to: '/app/family', label: session.workspace.kind === 'agency' ? 'Travellers' : 'Family', match: (p) => p.startsWith('/app/family') },
  ];
  const settings: NavItem[] = [
    { to: '/app/profile', label: 'Profile', match: (p) => p === '/app/profile' },
    { to: '/app/settings/security', label: 'Security', match: (p) => p === '/app/settings/security' },
    { to: '/app/settings/workspace', label: 'Workspace & people', match: (p) => p === '/app/settings/workspace' },
    { to: '/app/settings/billing', label: 'Plan & billing', match: (p) => p === '/app/settings/billing' },
    { to: '/app/settings/api', label: 'API keys', match: (p) => p === '/app/settings/api', show: admin && session.workspace.kind === 'agency' },
    { to: '/app/settings/audit', label: 'Activity log', match: (p) => p === '/app/settings/audit', show: admin },
    { to: '/app/admin', label: 'Platform admin', match: (p) => p.startsWith('/app/admin'), show: session.user.isPlatformAdmin },
  ];

  const switchTo = async (id: string) => {
    setSwitching(true);
    try {
      set(await api.switchWorkspace(id));
      navigate('/app');
    } finally {
      setSwitching(false);
      setMenuOpen(false);
    }
  };

  const { usage, entitlement } = session;
  return (
    <div className="app">
      <aside className={`sidebar${menuOpen ? ' sidebar--open' : ''}`} aria-label="App navigation">
        <div className="sidebar__top">
          <Wordmark to="/app" />
        </div>
        <Link to="/" className="sidebar__home" onClick={() => setMenuOpen(false)}>
          ← Back to home page
        </Link>

        <div className="workspace-switch">
          <label className="field__label" htmlFor="workspace-select">
            Workspace
          </label>
          <select id="workspace-select" className="input" value={session.workspace.id} disabled={switching} onChange={(event) => void switchTo(event.target.value)}>
            {session.workspaces.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>
                {workspace.name} {workspace.kind === 'agency' ? '(agency)' : ''}
              </option>
            ))}
          </select>
        </div>

        <nav className="sidebar__nav">
          {main.map((item) => (
            <Link key={item.to} to={item.to} className="sidebar__link" aria-current={item.match(path) ? 'page' : undefined} onClick={() => setMenuOpen(false)}>
              {item.label}
            </Link>
          ))}
          <p className="sidebar__group">Settings</p>
          {settings
            .filter((item) => item.show !== false)
            .map((item) => (
              <Link key={item.to} to={item.to} className="sidebar__link" aria-current={item.match(path) ? 'page' : undefined} onClick={() => setMenuOpen(false)}>
                {item.label}
              </Link>
            ))}
        </nav>

        <div className="sidebar__plan rg-band">
          <div className="sidebar__plan-top">
            <Badge tone={entitlement.planId === 'free' ? 'neutral' : 'accent'}>{entitlement.planName}</Badge>
            {entitlement.planId === 'free' ? (
              <Link to="/app/settings/billing" className="sidebar__upgrade">
                Upgrade
              </Link>
            ) : null}
          </div>
          <p className="meta">
            {usage.standard.used}/{usage.standard.limit} plans this month
            {usage.deep.limit > 0 || usage.deepCredits > 0 ? ` · ${Math.max(0, usage.deep.limit - usage.deep.used) + usage.deepCredits} deep left` : ''}
          </p>
        </div>

        <div className="sidebar__user">
          <Link to="/app/profile" className="sidebar__me">
            <Avatar name={session.user.name} size={34} />
            <span>
              <strong>{session.user.name}</strong>
              <span className="meta">{session.workspace.role}</span>
            </span>
          </Link>
          <button
            type="button"
            className="button button--tertiary button--sm"
            onClick={() =>
              void signOut().then(() => {
                navigate('/');
              })
            }
          >
            Sign out
          </button>
        </div>
      </aside>

      <div className="app__main">
        <div className="app__mobilebar">
          <Wordmark to="/app" />
          <Link to="/" className="button button--tertiary button--sm">
            Home
          </Link>
          <button type="button" className="button button--secondary button--sm" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
            Menu
          </button>
        </div>
        {session.workspace.state === 'suspended' ? (
          <div className="notice notice--error app__banner" role="alert">
            This workspace is suspended. You can read trips but not change them. Write to support@raahgir.in.
          </div>
        ) : null}
        {!session.user.emailVerified ? <VerifyBanner /> : null}
        <main className="app__content">{children}</main>
      </div>
    </div>
  );
}

function VerifyBanner() {
  const [sent, setSent] = useState(false);
  return (
    <div className="notice notice--info app__banner" role="status">
      Confirm your email so we can send trip links and receipts.{' '}
      <button
        type="button"
        className="button button--tertiary button--sm"
        disabled={sent}
        onClick={() =>
          void api.resendVerification().then(
            () => setSent(true),
            () => setSent(true),
          )
        }
      >
        {sent ? 'Sent. Check your inbox' : 'Resend link'}
      </button>
    </div>
  );
}
