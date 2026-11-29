import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, SESSION_EXPIRED_EVENT, api, type Session } from './api';

type SessionState = { status: 'loading' } | { status: 'anonymous' } | { status: 'signed-in'; session: Session };

interface SessionContextValue {
  state: SessionState;
  session: Session | null;
  /** Replace the session with a fresh server answer (after login, profile edits, upgrades). */
  set: (session: Session | null) => void;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const HINT_KEY = 'rg_signed_in';
/** Remembers, per browser, that this visitor signed in before, so headers can show the right button while the server wakes up. */
export function wasSignedIn(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
}
function rememberSignedIn(on: boolean) {
  try {
    if (on) localStorage.setItem(HINT_KEY, '1');
    else localStorage.removeItem(HINT_KEY);
  } catch {
    /* storage unavailable: the hint is only a nicety */
  }
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });

  const refresh = useCallback(async () => {
    try {
      setState({ status: 'signed-in', session: await api.me() });
      rememberSignedIn(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        rememberSignedIn(false);
        setState({ status: 'anonymous' });
      }
      else setState((current) => (current.status === 'loading' ? { status: 'anonymous' } : current));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const expired = () => setState({ status: 'anonymous' });
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  }, [refresh]);

  const value = useMemo<SessionContextValue>(
    () => ({
      state,
      session: state.status === 'signed-in' ? state.session : null,
      set: (session) => setState(session ? { status: 'signed-in', session } : { status: 'anonymous' }),
      refresh,
      signOut: async () => {
        await api.logout().catch(() => undefined);
        setState({ status: 'anonymous' });
      },
    }),
    [state, refresh],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}

/** For pages inside the app shell, where a session always exists. */
export function useSignedIn(): Session {
  const { session } = useSession();
  if (!session) throw new Error('useSignedIn used outside a signed-in page');
  return session;
}

const ROLE_RANK = { viewer: 0, planner: 1, admin: 2, owner: 3 } as const;

export function hasRole(session: Session, at: keyof typeof ROLE_RANK) {
  return ROLE_RANK[session.workspace.role] >= ROLE_RANK[at];
}
