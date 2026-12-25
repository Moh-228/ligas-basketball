import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  assignSlots,
  conflicts,
  groupedRounds,
  missingRounds,
  roundRobin,
  weekdayOf,
  type Booking,
  type Pairing,
} from '../src/features/schedule.ts';

const teams = (n: number) => Array.from({ length: n }, (_, i) => `t${i + 1}`);
const pair = (m: Pairing) => [m.home, m.away].sort().join('-');

describe('round robin', () => {
  for (let n = 2; n <= 16; n++) {
    for (const legs of [1, 2] as const) {
      test(`${n} teams, ${legs} leg(s)`, () => {
        const rounds = roundRobin(teams(n), legs);
        assert.equal(rounds.length, (n % 2 ? n : n - 1) * legs);

        for (const round of rounds) {
          const playing = round.flatMap((m) => [m.home, m.away]);
          assert.equal(new Set(playing).size, playing.length, 'a team plays twice in a round');
          assert.equal(round.length, Math.floor(n / 2));
        }

        const meetings = new Map<string, number>();
        for (const m of rounds.flat()) meetings.set(pair(m), (meetings.get(pair(m)) ?? 0) + 1);
        assert.equal(meetings.size, (n * (n - 1)) / 2);
        assert.ok([...meetings.values()].every((times) => times === legs));

        for (const team of teams(n)) {
          const home = rounds.flat().filter((m) => m.home === team).length;
          const away = rounds.flat().filter((m) => m.away === team).length;
          assert.ok(Math.abs(home - away) <= (legs === 1 ? 1 : 0), `${team}: ${home} home, ${away} away`);
        }
      });
    }
  }

  test('groups only play among themselves and share round numbers', () => {
    const rounds = groupedRounds([['a', 'b', 'c'], ['d', 'e', 'f', 'g']], 1);
    assert.equal(rounds.length, 3);
    assert.equal(rounds.flat().length, 3 + 6);
    assert.ok(rounds.flat().every((m) => 'abc'.includes(m.home) === 'abc'.includes(m.away)));
  });

  test('a late team only adds its own matches', () => {
    const existing = roundRobin(teams(4)).flat();
    const added = missingRounds([teams(5)], 1, existing);
    assert.deepEqual(
      added.flat().map(pair).sort(),
      ['t1-t5', 't2-t5', 't3-t5', 't4-t5'],
    );
    assert.equal(added.length, 4);
    assert.deepEqual(missingRounds([teams(4)], 1, existing), []);
    assert.equal(missingRounds([teams(4)], 2, existing).flat().length, 6);
  });
});

describe('dates and venues', () => {
  // 2027-03-06 is a Saturday.
  const calendar = {
    startDate: '2027-03-03',
    weekdays: [6],
    times: ['19:00', '18:00'],
    venues: ['v1'],
    busy: [],
  };

  test('one round per playing day, earliest time first', () => {
    const planned = assignSlots(roundRobin(teams(4)), calendar);
    assert.equal(weekdayOf('2027-03-06'), 6);
    assert.deepEqual(
      planned.map((m) => `${m.round} ${m.date} ${m.time}`),
      [
        '1 2027-03-06 18:00', '1 2027-03-06 19:00',
        '2 2027-03-13 18:00', '2 2027-03-13 19:00',
        '3 2027-03-20 18:00', '3 2027-03-20 19:00',
      ],
    );
  });

  test('what does not fit moves to the next playing day', () => {
    const planned = assignSlots(roundRobin(teams(6)).slice(0, 2), calendar, 4);
    assert.deepEqual(
      planned.map((m) => `${m.round} ${m.date}`),
      [
        '4 2027-03-06', '4 2027-03-06', '4 2027-03-13',
        '5 2027-03-20', '5 2027-03-20', '5 2027-03-27',
      ],
    );
  });

  test('skips venues taken by another division, and uses every venue', () => {
    const planned = assignSlots(roundRobin(teams(4)).slice(0, 1), {
      ...calendar,
      venues: ['v1', 'v2'],
      busy: [{ venue: 'v1', date: '2027-03-06', time: '17:30' }],
    });
    assert.deepEqual(planned.map((m) => `${m.time} ${m.venue}`), ['18:00 v2', '19:00 v1']);
  });

  test('works without venues', () => {
    const planned = assignSlots(roundRobin(teams(4)).slice(0, 1), { ...calendar, venues: [] });
    assert.deepEqual(planned.map((m) => m.venue), [null, null]);
  });

  test('nothing to plan without days or times', () => {
    assert.deepEqual(assignSlots(roundRobin(teams(4)), { ...calendar, times: [] }), []);
    assert.deepEqual(assignSlots(roundRobin(teams(4)), { ...calendar, weekdays: [] }), []);
  });
});

describe('manual edits', () => {
  const booking = (id: string, extra: Partial<Booking> = {}): Booking => ({
    match_id: id,
    home_team_id: `${id}h`,
    away_team_id: `${id}a`,
    venue_id: 'v1',
    local_date: '2027-03-06',
    local_time: '18:00',
    scorer_user_id: 's1',
    ...extra,
  });

  test('warns about venue, team and scorer clashes', () => {
    const match = booking('m1');
    assert.deepEqual(conflicts(match, [match]), []);
    assert.deepEqual(conflicts(match, [booking('m2')]), ['venue', 'scorer']);
    assert.deepEqual(
      conflicts(match, [booking('m2', { home_team_id: 'm1h', local_time: '21:00' })]),
      ['team'],
    );
    assert.deepEqual(conflicts(match, [booking('m2', { local_date: '2027-03-07' })]), []);
    assert.deepEqual(conflicts(booking('m1', { local_date: null }), [booking('m2')]), []);
  });
});
