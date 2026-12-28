import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  follow,
  publicBracket,
  unfollow,
  type PublicMatch,
  type PublicSeries,
} from '../src/features/publicView.ts';

const series = (id: string, round: number, extra: Partial<PublicSeries> = {}): PublicSeries => ({
  series_id: id, round, position: 1, is_third_place: false, home_seed: null, away_seed: null,
  home_team_id: null, away_team_id: null, winner_team_id: null, ...extra,
});
const game = (series_id: string, n: number): PublicMatch => ({
  match_id: `m${n}`, home_team_id: 'b', away_team_id: 'c', venue: null, status: 'scheduled',
  home_score: null, away_score: null, round: null, group_name: null, local_date: null,
  local_time: null, series_id, series_round: 1, series_rounds: 2, third_place: false,
  series_game: n,
});
const teams = new Map([['a', 'Uno'], ['b', 'Dos'], ['c', 'Tres']]);

describe('public bracket', () => {
  test('there is none without series', () => {
    assert.equal(publicBracket([], [], teams), null);
  });

  test('names, seeds, byes and games come together', () => {
    const bracket = publicBracket(
      [
        series('final', 2, { home_seed: 1, home_team_id: 'a' }),
        series('semi', 1, { home_seed: 2, away_seed: 3, home_team_id: 'b', away_team_id: 'c' }),
      ],
      [game('semi', 2), game('semi', 1)],
      teams,
    )!;
    assert.equal(bracket.size, 4);
    assert.equal(bracket.series_length, 3);
    assert.deepEqual(bracket.seeds.map((s) => s.name), ['Uno', 'Dos', 'Tres']);
    assert.deepEqual(bracket.series.map((s) => s.id), ['semi', 'final']);
    assert.deepEqual(bracket.series[0]!.matches.map((m) => m.game), [1, 2]);
    assert.equal(bracket.series[1]!.away_name, null);
  });
});

test('the last league opened goes first and is not repeated', () => {
  const list = follow(follow(follow([], { slug: 'a', name: 'A' }), { slug: 'b', name: 'B' }), {
    slug: 'a', name: 'A2',
  });
  assert.deepEqual(list.map((l) => l.name), ['A2', 'B']);
  assert.deepEqual(unfollow(list, 'a').map((l) => l.slug), ['b']);
});
