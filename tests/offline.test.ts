// The offline store on a real SQLite file, as on the phone.
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, describe, test } from 'node:test';
import { createOfflineStore, type OfflineApi } from '../src/features/offline.ts';
import type { SheetEvent } from '../src/features/scoresheet.ts';
import type { Sheet } from '../src/features/types.ts';

const files: string[] = [];
const databases: DatabaseSync[] = [];
after(() => {
  databases.forEach((db) => db.close());
  files.forEach((file) => rmSync(file, { force: true }));
});

/** Each call opens the same file again, like reopening the app. */
function sqlite(file: string) {
  const db = new DatabaseSync(file);
  databases.push(db);
  db.exec('create table if not exists kv (key text primary key, value text)');
  return {
    getItem: (key: string) =>
      (db.prepare('select value from kv where key = ?').get(key) as { value: string } | undefined)
        ?.value ?? null,
    setItem: (key: string, value: string) => {
      db.prepare('insert or replace into kv values (?, ?)').run(key, value);
    },
    removeItem: (key: string) => {
      db.prepare('delete from kv where key = ?').run(key);
    },
  };
}

const newFile = () => {
  const file = join(tmpdir(), `offline-${process.pid}-${files.length}.db`);
  rmSync(file, { force: true });
  files.push(file);
  return file;
};

const sheet = (events: SheetEvent[] = []): Sheet => ({
  match_id: 'm',
  status: 'scheduled',
  revision: 0,
  writable: true,
  organizer: false,
  modality: '5x5',
  rules: { periods: 4 },
  home: { id: 'h', name: 'Local' },
  away: { id: 'a', name: 'Visita' },
  players: [],
  attendance: [],
  events,
});

const basket = (n: number): SheetEvent => ({
  id: `e${n}`, seq: n, kind: 'score', team_id: 'h', points: 2, period: 1,
});

/** A server that stores what it receives, and can lose the connection. */
function server() {
  const stored = new Map<string, SheetEvent>();
  const calls: string[] = [];
  const state = {
    online: true,
    /** Saves, then the answer is lost on the way back. */
    loseAnswer: false,
    hold: false,
    finishError: undefined as string | undefined,
    finished: false,
  };
  const connected = () => {
    if (!state.online) throw new Error('Network request failed');
  };
  const api: OfflineApi = {
    async getSheet() {
      connected();
      return sheet([...stored.values()]);
    },
    async saveAttendance(_match, players) {
      connected();
      calls.push(`attendance ${players.join()}`);
    },
    async syncEvents(_match, events) {
      connected();
      calls.push(`events ${events.length}`);
      const ids = events.map((event) => event.id);
      if (state.hold) return { applied: [], held: ids, rejected: [] };
      events.forEach((event) => stored.set(event.id, event));
      if (state.loseAnswer) throw new Error('Network request failed');
      return { applied: ids, held: [], rejected: [] };
    },
    async finishMatch(_match, expected) {
      connected();
      calls.push(`finish ${expected.length}`);
      if (state.finishError) throw { message: state.finishError };
      state.finished = true;
    },
  };
  return { api, stored, calls, state };
}

const ids = (events: SheetEvent[]) => events.map((event) => event.id);

describe('without connection', () => {
  test('captures survive closing the app and go out in order, once', async () => {
    const file = newFile();
    const remote = server();
    remote.state.online = false;
    const first = createOfflineStore('u', sqlite(file), remote.api);
    first.save(sheet());
    first.add('m', [basket(1), basket(2)]);
    await assert.rejects(first.sync('m'), /Network/);

    const reopened = createOfflineStore('u', sqlite(file), remote.api);
    reopened.add('m', [basket(3)]);
    assert.deepEqual(ids(reopened.view('m').events), ['e1', 'e2', 'e3']);
    assert.equal(reopened.pendingCaptures(), 3);

    remote.state.online = true;
    await reopened.syncAll();
    await reopened.syncAll();
    assert.deepEqual([...remote.stored.keys()], ['e1', 'e2', 'e3']);
    assert.deepEqual(remote.calls, ['events 3']);
    assert.equal(reopened.view('m').unsent, false);
    // Still there to look at without network.
    assert.deepEqual(ids(reopened.view('m').events), ['e1', 'e2', 'e3']);
  });

  test('a lost answer is sent again without duplicating', async () => {
    const remote = server();
    const store = createOfflineStore('u', sqlite(newFile()), remote.api);
    store.save(sheet());
    store.add('m', [basket(1)]);
    remote.state.loseAnswer = true;
    await assert.rejects(store.sync('m'), /Network/);
    assert.equal(store.view('m').pending, 1);
    remote.state.loseAnswer = false;
    await store.sync('m');
    assert.equal(remote.stored.size, 1);
    assert.equal(store.view('m').events.length, 1);
  });

  test('many captures go in batches', async () => {
    const remote = server();
    const store = createOfflineStore('u', sqlite(newFile()), remote.api);
    store.save(sheet());
    store.add('m', Array.from({ length: 120 }, (_, n) => basket(n)));
    await store.sync('m');
    assert.deepEqual(remote.calls, ['events 50', 'events 50', 'events 20']);
  });

  test('finishing waits for attendance and captures, then closes', async () => {
    const remote = server();
    remote.state.online = false;
    const store = createOfflineStore('u', sqlite(newFile()), remote.api);
    store.save(sheet());
    store.setAttendance('m', ['p1', 'p2']);
    store.add('m', [basket(1)]);
    store.setFinishing('m', true);
    await store.syncAll();
    assert.deepEqual([store.view('m').finishing, remote.calls.length], [true, 0]);
    assert.deepEqual(store.view('m').attendance, ['p1', 'p2']);

    remote.state.online = true;
    await store.syncAll();
    assert.deepEqual(remote.calls, ['attendance p1,p2', 'events 1', 'finish 1']);
    assert.equal(store.view('m').sheet!.status, 'finished');
    assert.equal(store.view('m').unsent, false);
  });

  test('held captures are reported and the match is not closed', async () => {
    const remote = server();
    remote.state.hold = true;
    const store = createOfflineStore('u', sqlite(newFile()), remote.api);
    store.save(sheet());
    store.add('m', [basket(1)]);
    store.setFinishing('m', true);
    await store.sync('m');
    const view = store.view('m');
    assert.deepEqual([view.problem!.held, view.finishing, view.events.length], [1, false, 0]);
    assert.equal(remote.state.finished, false);
    store.dismissProblem('m');
    assert.equal(store.view('m').problem, undefined);
  });

  test('a refusal to finish is kept to show it', async () => {
    const remote = server();
    remote.state.finishError = 'a match cannot end tied';
    const store = createOfflineStore('u', sqlite(newFile()), remote.api);
    store.save(sheet());
    store.setFinishing('m', true);
    await store.sync('m');
    assert.equal(store.view('m').finishing, false);
    assert.match(store.view('m').problem!.error!, /tied/);
  });
});

describe('the stored copy', () => {
  test('a sheet fetched before a send does not erase what was sent', async () => {
    const remote = server();
    const store = createOfflineStore('u', sqlite(newFile()), remote.api);
    store.save(sheet());
    const mark = store.mark();
    const old = await remote.api.getSheet('m');
    store.add('m', [basket(1)]);
    await store.sync('m');
    store.save(old, mark);
    assert.deepEqual(ids(store.view('m').events), ['e1']);
  });

  test('closed matches are forgotten unless something is unsent', () => {
    const remote = server();
    const store = createOfflineStore('u', sqlite(newFile()), remote.api);
    store.save(sheet());
    store.add('m', [basket(1)]);
    store.prune([]);
    assert.ok(store.view('m').sheet);
    const clean = createOfflineStore('u', sqlite(newFile()), remote.api);
    clean.save(sheet());
    clean.prune([]);
    assert.equal(clean.view('m').sheet, undefined);
  });

  test('each account only sees its own', () => {
    const file = newFile();
    const remote = server();
    createOfflineStore('u', sqlite(file), remote.api).add('m', [basket(1)]);
    assert.equal(createOfflineStore('other', sqlite(file), remote.api).hasUnsent(), false);
  });
});
