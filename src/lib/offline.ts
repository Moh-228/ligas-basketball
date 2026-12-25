// Connects the offline store to this phone: storage, network and the signed-in user.
import * as Network from 'expo-network';
import { useEffect, useReducer } from 'react';
import { AppState } from 'react-native';
import { finishMatch, getSheet, saveAttendance, syncEvents } from '@/features/api';
import { createOfflineStore, type OfflineStore } from '@/features/offline';
import type { Match } from '@/features/types';
import { deviceId } from './device';
import { isNetworkError } from './errors';
import { useSession } from './session';
import { supabase } from './supabase';

const offline = () => new Error('Network request failed');

/** Runs a request, giving up quickly when there is no usable network. */
export async function request<T>(run: () => Promise<T>): Promise<T> {
  const network = await Network.getNetworkStateAsync().catch(() => null);
  if (network?.isConnected === false) throw offline();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(offline()), 8000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

const stores = new Map<string, OfflineStore>();

export function offlineStore(user: string) {
  let store = stores.get(user);
  if (!store) {
    // Without a fresh session nothing is sent: it must go in the name of who captured it.
    const asUser = <T>(run: () => Promise<T>) =>
      request(async () => {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user.id !== user) throw offline();
        return run();
      });
    store = createOfflineStore(user, localStorage, {
      getSheet: (match) => asUser(() => getSheet(match)),
      saveAttendance: (match, players) =>
        asUser(() => saveAttendance(match, deviceId(), players)),
      syncEvents: (match, events) => asUser(() => syncEvents(match, deviceId(), events)),
      finishMatch: (match, expected) => asUser(() => finishMatch(match, deviceId(), expected)),
    });
    stores.set(user, store);
  }
  return store;
}

/** The store of the signed-in user; the screen redraws when it changes. */
export function useOffline() {
  const store = offlineStore(useSession().session?.user.id ?? '');
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => store.subscribe(redraw), [store]);
  return store;
}

/** Sends what is waiting when the app opens, returns or gets its connection back. */
export function useAutoSync() {
  const user = useSession().session?.user.id;
  useEffect(() => {
    if (!user) return;
    const store = offlineStore(user);
    const send = () => {
      if (store.hasUnsent()) void store.syncAll();
    };
    send();
    const timer = setInterval(send, 5000);
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') send();
    });
    const network = Network.addNetworkStateListener(send);
    return () => {
      clearInterval(timer);
      app.remove();
      network.remove();
    };
  }, [user]);
}

/** Keeps a copy of the matches assigned to this person, to score them without network. */
export async function downloadMatches(store: OfflineStore, matches: Match[], user: string) {
  const open = matches.filter((m) => m.status === 'scheduled' || m.status === 'in_progress');
  store.prune(open.map((m) => m.match_id));
  for (const match of open.filter((m) => m.scorer_user_id === user)) {
    const mark = store.mark();
    try {
      store.save(await request(() => getSheet(match.match_id)), mark);
    } catch (error) {
      if (isNetworkError(error)) return;
    }
  }
}
