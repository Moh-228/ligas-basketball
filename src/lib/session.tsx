import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { authKey, supabase } from './supabase';

/** The session kept on the phone, even if it could not be renewed yet. */
const stored = (): Session | null => JSON.parse(localStorage.getItem(authKey) ?? 'null');

const SessionContext = createContext<{ session: Session | null; loading: boolean }>({
  session: null,
  loading: true,
});

export function SessionProvider({ children }: { children: ReactNode }) {
  // Without network an expired session cannot be renewed, and Supabase reports none.
  // It is still on the phone, so scoring must not end at the sign-in screen.
  const [session, setSession] = useState<Session | null>(stored);
  const [loading, setLoading] = useState(() => !stored());

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => setSession(data.session ?? stored()))
      .finally(() => setLoading(false));
    // Signing out, or a session the server rejects, also removes the stored copy.
    const { data } = supabase.auth.onAuthStateChange((_event, next) =>
      setSession(next ?? stored()),
    );
    return () => data.subscription.unsubscribe();
  }, []);

  return <SessionContext.Provider value={{ session, loading }}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);
