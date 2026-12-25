// Captures waiting to be sent. Each one is stored before anything goes over the
// network, and only leaves the queue when the server has answered for it.
import type { SheetEvent } from '../features/scoresheet.ts';

export interface SyncResult {
  applied: string[];
  held: string[];
  rejected: { id: string; message: string }[];
}

export interface Storage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function createQueue(
  key: string,
  storage: Storage,
  send: (events: SheetEvent[]) => Promise<SyncResult>,
) {
  const read = (): SheetEvent[] => JSON.parse(storage.getItem(key) ?? '[]');
  const write = (events: SheetEvent[]) => storage.setItem(key, JSON.stringify(events));
  let running: Promise<SyncResult> | undefined;

  async function drain() {
    const total: SyncResult = { applied: [], held: [], rejected: [] };
    for (let batch = read(); batch.length > 0; batch = read()) {
      const result = await send(batch.slice(0, 50));
      const answered = new Set([
        ...result.applied,
        ...result.held,
        ...result.rejected.map((item) => item.id),
      ]);
      // Never spin if the server answers about none of them.
      if (!batch.some((event) => answered.has(event.id))) break;
      // Read again: more may have been captured while sending.
      write(read().filter((event) => !answered.has(event.id)));
      total.applied.push(...result.applied);
      total.held.push(...result.held);
      total.rejected.push(...result.rejected);
    }
    return total;
  }

  return {
    pending: read,
    add(event: SheetEvent) {
      write([...read(), event]);
    },
    /** Sends what is waiting, one request at a time. Throws if the network fails. */
    flush(): Promise<SyncResult> {
      // A capture made while a send is ending is picked up by the next call.
      running ??= drain().finally(() => {
        running = undefined;
      });
      return running;
    },
  };
}
