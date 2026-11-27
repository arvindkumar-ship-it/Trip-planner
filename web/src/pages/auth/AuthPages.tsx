import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api, type Session } from '../../api';
import { Link, navigate, useDocumentTitle, useLocation } from '../../router';
import { useSession } from '../../session';
import { Logo } from '../../components/Shell';
import { Field, Notice } from '../../components/ui';
import { Loading, useAction } from '../../components/kit';
import { loadDraft } from '../../draft';

/** Only same-site paths are allowed as a post-login destination (no open redirects). */
function safeNext(value: string | null, fallback = '/app') {
  return value && value.startsWith('/') && !value.startsWith('//') ? value : fallback;
}

/** A plan tried before signing up becomes the first saved trip. */
export const PENDING_TRY_KEY = 'raahgir.try.pending';

async function afterSignIn(session: Session, next: string) {
  try {
    if (localStorage.getItem(PENDING_TRY_KEY) === '1') {
      localStorage.removeItem(PENDING_TRY_KEY);
      const trip = await api.createTrip({ draft: loadDraft() });
      navigate(`/app/trips/${trip.id}?imported=1`, { replace: true });
      return;
    }
  } catch {
    // Import is a convenience; the account works without it.
  }
  void session;
  navigate(next, { replace: true });
}

function AuthLayout({ title, subtitle, children, aside }: { title: string; subtitle?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="auth">
      <div className="auth__panel">
        <Link to="/" className="brand auth__brand">
          <Logo size={32} />
          <span className="wordmark">
            Raahgir <span className="wordmark__hindi" lang="hi">राहगीर</span>
          </span>
        </Link>
        <div className="auth__card rg-card rg-folio rg-arch">
          <h1>{title}</h1>
          {subtitle ? <p className="muted auth__subtitle">{subtitle}</p> : null}
          {children}
        </div>
      </div>
      <aside className="auth__aside rg-hero" aria-hidden="true">
        {aside ?? (
          <blockquote className="auth__quote rg-card rg-folio">
            <p>“Dadi did the whole of Jaipur and still wanted to go to Bapu Bazaar at night. First trip where nobody fought.”</p>
            <footer>What we want every family to say after a Raahgir trip</footer>
          </blockquote>
        )}
      </aside>
    </div>
  );
}

export function Login() {
  useDocumentTitle('Sign in');
  const { search } = useLocation();
  const { set, session } = useSession();
  const { busy, error, run } = useAction();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const next = safeNext(search.get('next'));

  useEffect(() => {
    if (session) navigate(next, { replace: true });
  }, [session, next]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const fresh = await api.login(email, password);
      set(fresh);
      await afterSignIn(fresh, next);
    });
  };

  return (
    <AuthLayout title="Welcome back" subtitle={<>New here? <Link to={`/signup${search.toString() ? `?${search}` : ''}`}>Create a free account</Link></>}>
      <form className="auth__form" onSubmit={submit} noValidate>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Field label="Email">{(id) => <input id={id} className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label="Password">
          {(id) => <input id={id} className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        <button type="submit" className="button button--primary auth__submit" disabled={busy || !email || !password}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <Link to="/forgot-password" className="auth__aux">
          Forgot your password?
        </Link>
      </form>
    </AuthLayout>
  );
}

export function Signup() {
  useDocumentTitle('Create your account');
  const { search } = useLocation();
  const { set, session } = useSession();
  const { busy, error, run } = useAction();
  const inviteToken = search.get('invite') ?? undefined;
  const intent = search.get('intent');
  const [form, setForm] = useState({ name: '', email: search.get('email') ?? '', password: '', marketingOptIn: false, accepted: false });
  const update = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const fromTry = typeof localStorage !== 'undefined' && localStorage.getItem(PENDING_TRY_KEY) === '1';

  useEffect(() => {
    if (session && !busy) navigate('/app', { replace: true });
  }, [session, busy]);

  const strength = passwordStrength(form.password);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const fresh = await api.signup({ name: form.name, email: form.email, password: form.password, marketingOptIn: form.marketingOptIn, inviteToken });
      set(fresh);
      await afterSignIn(fresh, intent === 'agency' ? '/app/settings/workspace?create=agency' : safeNext(search.get('next'), '/app?welcome=1'));
    });
  };

  return (
    <AuthLayout
      title={inviteToken ? 'Join your team on Raahgir' : 'Plan your first trip free'}
      subtitle={<>Already have an account? <Link to={`/login${search.toString() ? `?${search}` : ''}`}>Sign in</Link></>}
      aside={
        <div className="auth__perks rg-card rg-folio">
          <h2>Explorer is free</h2>
          <ul className="checklist">
            <li>8 family plans every month</li>
            <li>Trips up to 3 days, up to 8 travellers</li>
            <li>Save your family once, reuse on every trip</li>
            <li>Share links for the family WhatsApp group</li>
          </ul>
        </div>
      }
    >
      {fromTry ? <Notice tone="success">Your tried plan will be saved to your account as your first trip.</Notice> : null}
      <form className="auth__form" onSubmit={submit} noValidate>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Field label="Your name">{(id) => <input id={id} className="input" autoComplete="name" required maxLength={60} value={form.name} onChange={(e) => update({ name: e.target.value })} />}</Field>
        <Field label="Email">
          {(id) => <input id={id} className="input" type="email" autoComplete="email" required value={form.email} readOnly={Boolean(inviteToken && search.get('email'))} onChange={(e) => update({ email: e.target.value })} />}
        </Field>
        <Field label="Password" hint="At least 10 characters. A short sentence works well.">
          {(id) => <input id={id} className="input" type="password" autoComplete="new-password" required value={form.password} onChange={(e) => update({ password: e.target.value })} />}
        </Field>
        {form.password ? (
          <div className={`strength strength--${strength.level}`} aria-live="polite">
            <span className="strength__bar">
              <span style={{ width: `${strength.score * 25}%` }} />
            </span>
            <span className="meta">{strength.label}</span>
          </div>
        ) : null}
        <label className="checkbox">
          <input type="checkbox" checked={form.accepted} onChange={(e) => update({ accepted: e.target.checked })} />
          <span>
            I agree to the <Link to="/terms">terms</Link> and <Link to="/privacy">privacy policy</Link>.
          </span>
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={form.marketingOptIn} onChange={(e) => update({ marketingOptIn: e.target.checked })} />
          <span>Send me a note when a new city opens (at most monthly).</span>
        </label>
        <button type="submit" className="button button--primary auth__submit" disabled={busy || !form.accepted || !form.name.trim() || !form.email || form.password.length < 10}>
          {busy ? 'Creating your account…' : 'Create account'}
        </button>
      </form>
    </AuthLayout>
  );
}

function passwordStrength(password: string) {
  let score = 0;
  if (password.length >= 10) score++;
  if (password.length >= 14) score++;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
  if (/[^A-Za-z]/.test(password) && new Set(password).size >= 8) score++;
  const level = score <= 1 ? 'weak' : score === 2 ? 'fair' : 'good';
  return { score, level, label: password.length < 10 ? `${10 - password.length} more characters` : level === 'weak' ? 'Could be stronger' : level === 'fair' ? 'Fair' : 'Strong' };
}

export function ForgotPassword() {
  useDocumentTitle('Reset your password');
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  return (
    <AuthLayout title="Forgot your password?" subtitle="We will email you a link to choose a new one.">
      {sent ? (
        <Notice tone="success">{sent}</Notice>
      ) : (
        <form
          className="auth__form"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => setSent((await api.forgot(email)).message));
          }}
        >
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Field label="Email">{(id) => <input id={id} className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
          <button type="submit" className="button button--primary auth__submit" disabled={busy || !email}>
            Send reset link
          </button>
        </form>
      )}
      <Link to="/login" className="auth__aux">
        Back to sign in
      </Link>
    </AuthLayout>
  );
}

export function ResetPassword() {
  useDocumentTitle('Choose a new password');
  const { search } = useLocation();
  const token = search.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <AuthLayout title="Choose a new password" subtitle="This signs you out on every other device.">
      {done ? (
        <>
          <Notice tone="success">Password changed. Sign in with your new password.</Notice>
          <Link to="/login" className="button button--primary auth__submit">
            Sign in
          </Link>
        </>
      ) : (
        <form
          className="auth__form"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await api.reset(token, password);
              setDone(true);
            });
          }}
        >
          {!token ? <Notice tone="error">This link is incomplete. Open it again from the email.</Notice> : null}
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Field label="New password" hint="At least 10 characters.">
            {(id) => <input id={id} className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
          <button type="submit" className="button button--primary auth__submit" disabled={busy || !token || password.length < 10}>
            Save password
          </button>
        </form>
      )}
    </AuthLayout>
  );
}

export function VerifyEmail() {
  useDocumentTitle('Confirm email');
  const { search } = useLocation();
  const { refresh } = useSession();
  const [state, setState] = useState<'working' | 'done' | string>('working');
  useEffect(() => {
    api.verifyEmail(search.get('token') ?? '').then(
      () => {
        setState('done');
        void refresh();
      },
      (error: Error) => setState(error.message),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <AuthLayout title="Confirming your email">
      {state === 'working' ? <Loading /> : state === 'done' ? <Notice tone="success">Your email is confirmed. Thank you.</Notice> : <Notice tone="error">{state}</Notice>}
      <Link to="/app" className="button button--primary auth__submit">
        Go to your trips
      </Link>
    </AuthLayout>
  );
}

export function AcceptInvite() {
  useDocumentTitle('Invitation');
  const { search } = useLocation();
  const token = search.get('token') ?? '';
  const { session, set } = useSession();
  const [invite, setInvite] = useState<Awaited<ReturnType<typeof api.invitation>> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { busy, error, run } = useAction();

  useEffect(() => {
    api.invitation(token).then(setInvite, (e: Error) => setLoadError(e.message));
  }, [token]);

  if (loadError) {
    return (
      <AuthLayout title="Invitation not available">
        <Notice tone="error">{loadError}</Notice>
        <Link to="/" className="auth__aux">
          Go to Raahgir
        </Link>
      </AuthLayout>
    );
  }
  if (!invite) return <AuthLayout title="Opening invitation…"><Loading /></AuthLayout>;

  const here = encodeURIComponent(`/invite?token=${token}`);
  return (
    <AuthLayout title={`Join ${invite.workspaceName}`} subtitle={`${invite.invitedBy} invited ${invite.email} as ${invite.role}.`}>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {session ? (
        session.user.email.toLowerCase() === invite.email.toLowerCase() ? (
          <button
            type="button"
            className="button button--primary auth__submit"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                set(await api.acceptInvitation(token));
                navigate('/app');
              })
            }
          >
            Accept and open {invite.workspaceName}
          </button>
        ) : (
          <Notice tone="warning">
            You are signed in as {session.user.email}. Sign out and sign in as {invite.email} to accept.
          </Notice>
        )
      ) : invite.accountExists ? (
        <Link to={`/login?next=${here}`} className="button button--primary auth__submit">
          Sign in to accept
        </Link>
      ) : (
        <Link to={`/signup?invite=${encodeURIComponent(token)}&email=${encodeURIComponent(invite.email)}`} className="button button--primary auth__submit">
          Create your account
        </Link>
      )}
    </AuthLayout>
  );
}
