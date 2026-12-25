import 'expo-sqlite/localStorage/install';
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const isConfigured = Boolean(url && key);

// The same name Supabase uses by default, spelled out to read it without network.
export const authKey = `sb-${new URL(url || 'http://localhost:54321').hostname.split('.')[0]}-auth-token`;

export const supabase = createClient(url || 'http://localhost:54321', key || 'missing', {
  auth: {
    storage: localStorage,
    storageKey: authKey,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

/** Returns the data of a Supabase response, or throws its error. */
export function unwrap<T>(response: { data: T | null; error: { message: string } | null }): T {
  if (response.error) throw response.error;
  return response.data as T;
}
