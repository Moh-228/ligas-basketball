// The leagues opened on this phone without an account. localStorage is the
// SQLite-backed one installed by the Supabase client.
import type { FollowedLeague } from '@/features/publicView';
import './supabase';

const key = 'followed-leagues';

export function followedLeagues(): FollowedLeague[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '[]') as FollowedLeague[];
  } catch {
    return [];
  }
}

export const saveFollowed = (list: FollowedLeague[]) =>
  localStorage.setItem(key, JSON.stringify(list));
