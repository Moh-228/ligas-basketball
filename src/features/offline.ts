// What the phone keeps so a match can be scored without connection: a copy of the
// sheet, and whatever still has to reach the server (attendance, captures and the
// request to finish). Everything is stored before anything goes over the network.
import { createQueue, type SyncResult } from '../lib/eventQueue.ts';
import { isNetworkError } from '../lib/errors.ts';
import type { SheetEvent } from './scoresheet.ts';
import type { Sheet } from './types.ts';

export interface OfflineStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface OfflineApi {
  getSheet(match: string): Promise<Sheet>;
  saveAttendance(match: string, players: string[]): Promise<void>;
  syncEvents(match: string, events: SheetEvent[]): Promise<SyncResult>;
  finishMatch(match: string, expected: string[]): Promise<void>;
}

/** Why someone has to look at a match. */
export interface Problem {
  held: number;
  rejected: number;
  /** The server's message when it refused something. */
  error?: string;
}

export interface MatchState {
  /** Absent when the match was never downloaded. */
  sheet?: Sheet;
  events: SheetEvent[];
  attendance: string[];
  /** Captures not sent yet. */
  pending: number;
  /** Finished on this phone, waiting for the server. */
  finishing: boolean;
  /** Something is still waiting to be sent. */
  unsent: boolean;
  problem?: Problem;
}

const refusal =
  /not allowed|another phone is capturing|match is closed|cannot end tied|captures were not sent/i;

const message = (error: unknown) =>
  typeof error === 'object' && error !== null && 'message' in error
    ? String(error.message)
    : String(error);

export function createOfflineStore(user: string, storage: OfflineStorage, api: OfflineApi) {
  const key = (name: string) => `offline:${user}:${name}`;
  const read = <T>(name: string): T | undefined => {
    const value = storage.getItem(key(name));
    return value === null ? undefined : (JSON.parse(value) as T);
  };
  const write = (name: string, value: unknown) =>
    value === undefined
      ? storage.removeItem(key(name))
      : storage.setItem(key(name), JSON.stringify(value));

  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());

  const index = () => read<string[]>('index') ?? [];
  const remember = (match: string) => {
    const ids = index();
    if (!ids.includes(match)) write('index', [...ids, match]);
  };

  // Events the server took since the app started. A copy of the sheet fetched
  // before they arrived must not erase them.
  const taken: { match: string; event: SheetEvent }[] = [];

  const setProblem = (match: string, change: Partial<Problem>) =>
    write(`problem:${match}`, {
      held: 0,
      rejected: 0,
      ...read<Problem>(`problem:${match}`),
      ...change,
    });

  const queues = new Map<string, ReturnType<typeof createQueue>>();
  function queueOf(match: string) {
    let queue = queues.get(match);
    if (!queue) {
      queue = createQueue(key(`queue:${match}`), storage, async (events) => {
        const result = await api.syncEvents(match, events);
        // Stored before the queue lets go of them.
        const sheet = read<Sheet>(`sheet:${match}`);
        const applied = events.filter((event) => result.applied.includes(event.id));
        taken.push(...applied.map((event) => ({ match, event })));
        if (sheet) {
          const known = new Set(sheet.events.map((event) => event.id));
          write(`sheet:${match}`, {
            ...sheet,
            events: [...sheet.events, ...applied.filter((event) => !known.has(event.id))],
          });
        }
        if (result.held.length > 0 || result.rejected.length > 0) {
          const problem = read<Problem>(`problem:${match}`);
          setProblem(match, {
            held: (problem?.held ?? 0) + result.held.length,
            rejected: (problem?.rejected ?? 0) + result.rejected.length,
          });
        }
        return result;
      });
      queues.set(match, queue);
    }
    return queue;
  }

  function view(match: string): MatchState {
    const sheet = read<Sheet>(`sheet:${match}`);
    const queued = queueOf(match).pending();
    const attendance = read<string[]>(`attendance:${match}`);
    const finishing = read<boolean>(`finish:${match}`) === true;
    const sent = sheet?.events ?? [];
    const known = new Set(sent.map((event) => event.id));
    return {
      sheet,
      events: [...sent, ...queued.filter((event) => !known.has(event.id))],
      attendance: attendance ?? sheet?.attendance ?? [],
      pending: queued.length,
      finishing,
      unsent: queued.length > 0 || attendance !== undefined || finishing,
      problem: read<Problem>(`problem:${match}`),
    };
  }

  async function send(match: string) {
    const players = read<string[]>(`attendance:${match}`);
    if (players) {
      try {
        await api.saveAttendance(match, players);
        const sheet = read<Sheet>(`sheet:${match}`);
        if (sheet) write(`sheet:${match}`, { ...sheet, attendance: players });
        write(`attendance:${match}`, undefined);
      } catch (error) {
        if (!refusal.test(message(error))) throw error;
        // The captures still matter: they are kept for review.
        write(`attendance:${match}`, undefined);
        setProblem(match, { error: message(error) });
      }
    }
    try {
      await queueOf(match).flush();
    } catch (error) {
      if (!refusal.test(message(error))) throw error;
      setProblem(match, { error: message(error) });
      return;
    }
    if (read<boolean>(`finish:${match}`) !== true) return;
    const problem = read<Problem>(`problem:${match}`);
    if (problem && (problem.held > 0 || problem.rejected > 0)) {
      // Someone has to look before the result is closed.
      write(`finish:${match}`, undefined);
      return;
    }
    const sheet = read<Sheet>(`sheet:${match}`);
    try {
      await api.finishMatch(match, (sheet?.events ?? []).map((event) => event.id));
      if (sheet) write(`sheet:${match}`, { ...read<Sheet>(`sheet:${match}`)!, status: 'finished' });
      write(`finish:${match}`, undefined);
    } catch (error) {
      if (!refusal.test(message(error))) throw error;
      write(`finish:${match}`, undefined);
      setProblem(match, { error: message(error) });
    }
  }

  // One send at a time: each call waits for the one before it.
  let chain: Promise<unknown> = Promise.resolve();
  function sync(match: string) {
    const next = chain.catch(() => undefined).then(() => send(match));
    chain = next;
    return next.finally(notify);
  }

  let syncingAll: Promise<void> | undefined;
  /** Sends everything that is waiting. Stops quietly when there is no network. */
  function syncAll() {
    syncingAll ??= (async () => {
      for (const match of index()) {
        if (!view(match).unsent) continue;
        try {
          await sync(match);
        } catch (error) {
          if (isNetworkError(error)) break;
          setProblem(match, { error: message(error) });
          notify();
        }
      }
    })().finally(() => {
      syncingAll = undefined;
    });
    return syncingAll;
  }

  return {
    view,
    sync,
    syncAll,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Take it before asking the server for a sheet, and pass it to `save`. */
    mark: () => taken.length,
    /** Keeps the server's copy of a sheet. */
    save(sheet: Sheet, mark = taken.length) {
      const match = sheet.match_id;
      const known = new Set(sheet.events.map((event) => event.id));
      const newer = taken
        .slice(mark)
        .filter((item) => item.match === match && !known.has(item.event.id))
        .map((item) => item.event);
      write(`sheet:${match}`, { ...sheet, events: [...sheet.events, ...newer] });
      remember(match);
      notify();
    },
    add(match: string, events: SheetEvent[]) {
      remember(match);
      for (const event of events) queueOf(match).add(event);
      notify();
    },
    setAttendance(match: string, players: string[]) {
      remember(match);
      write(`attendance:${match}`, players);
      notify();
    },
    setFinishing(match: string, finishing: boolean) {
      remember(match);
      write(`finish:${match}`, finishing || undefined);
      notify();
    },
    dismissProblem(match: string) {
      write(`problem:${match}`, undefined);
      notify();
    },
    pendingCaptures: () => index().reduce((total, match) => total + view(match).pending, 0),
    hasUnsent: () => index().some((match) => view(match).unsent),
    /** Forgets matches that are over, unless something of theirs has not been sent. */
    prune(open: string[]) {
      const keep = index().filter((match) => {
        const state = view(match);
        if (open.includes(match) || state.unsent || state.problem) return true;
        write(`sheet:${match}`, undefined);
        return false;
      });
      write('index', keep);
      notify();
    },
    saveList(matches: unknown) {
      write('matches', matches);
    },
    list: <T>() => read<T>('matches'),
  };
}

export type OfflineStore = ReturnType<typeof createOfflineStore>;
