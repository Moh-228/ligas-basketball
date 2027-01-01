import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { myAccount } from '@/features/api';
import { request } from './request';
import { authKey, supabase } from './supabase';

/** The session kept on the phone, even if it could not be renewed yet. */
const stored = (): Session | null => JSON.parse(localStorage.getItem(authKey) ?? 'null');

/** Whether the account may use the private part of the app. */
export type AccountStatus = 'ok' | 'pending' | 'disabled';

const statusKey = (user: string) => `account-status:${user}`;
const storedStatus = (user: string) =>
  localStorage.getItem(statusKey(user)) as AccountStatus | null;

interface Value {
  session: Session | null;
  loading: boolean;
  /** Undefined without a session, and until a new one is first checked. */
  account: AccountStatus | undefined;
  checkAccount: () => Promise<AccountStatus | undefined>;
}

const SessionContext = createContext<Value>({
  session: null,
  loading: true,
  account: undefined,
  checkAccount: async () => undefined,
});

export function SessionProvider({ children }: { children: ReactNode }) {
  // Without network an expired session cannot be renewed, and Supabase reports none.
  // It is still on the phone, so scoring must not end at the sign-in screen.
  const [session, setSession] = useState<Session | null>(stored);
  const [loading, setLoading] = useState(() => !stored());
  const [checked, setChecked] = useState<{ user: string; status: AccountStatus }>();
  const userId = session?.user.id;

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

  const checkAccount = useCallback(async () => {
    if (!userId) return;
    let status: AccountStatus;
    try {
      const found = await request(myAccount);
      status = found.disabled ? 'disabled' : found.pending ? 'pending' : 'ok';
      localStorage.setItem(statusKey(userId), status);
    } catch {
      // Without network nothing new is known, and scoring goes on. The database
      // refuses whatever the account may not do.
      status = storedStatus(userId) ?? 'ok';
    }
    setChecked({ user: userId, status });
    return status;
  }, [userId]);

  useEffect(() => {
    void checkAccount();
    const listener = AppState.addEventListener(
      'change',
      (state) => state === 'active' && void checkAccount(),
    );
    return () => listener.remove();
  }, [checkAccount]);

  const account = !userId
    ? undefined
    : checked?.user === userId
      ? checked.status
      : (storedStatus(userId) ?? undefined);

  return (
    <SessionContext.Provider value={{ session, loading, account, checkAccount }}>
      {children}
    </SessionContext.Provider>
  );
}

export const useSession = () => useContext(SessionContext);
