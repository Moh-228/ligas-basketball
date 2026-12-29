import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Match, Sheet } from '../src/features/types.ts';
import { scoresheetFileName, scoresheetHtml } from '../src/lib/scoresheetHtml.ts';

const match = {
  league_name: 'Liga', competition_name: 'Apertura', category_name: 'Libre', branch: 'men',
  status: 'finished', local_date: '2027-01-10', local_time: '18:00:00', venue_name: 'Gimnasio',
  home_score: 5, away_score: 1,
} as Match;

const sheet: Sheet = {
  match_id: 'm', status: 'finished', revision: 1, writable: true, organizer: true,
  modality: '5x5', rules: { periods: 4, personal_foul_limit: 5 },
  home: { id: 'h', name: 'Halcones <b>' }, away: { id: 'a', name: 'Toros' },
  players: [
    { team_id: 'h', player_id: 'p1', jersey: '23', name: 'Ana Prueba' },
    { team_id: 'a', player_id: 'p2', jersey: '7', name: 'Luis Ejemplo' },
  ],
  attendance: ['p1'],
  events: [
    { id: '1', kind: 'score', team_id: 'h', player_id: 'p1', points: 2, period: 1 },
    { id: '2', kind: 'score', team_id: 'h', player_id: 'p1', points: 3, period: 2 },
    { id: '3', kind: 'score', team_id: 'a', player_id: 'p2', points: 1, period: 2 },
    { id: '4', kind: 'score', team_id: 'a', player_id: 'p2', points: 3, period: 2 },
    { id: '5', kind: 'void', voided_event_id: '4' },
    { id: '6', kind: 'foul', foul_type: 'U', team_id: 'h', player_id: 'p1', period: 3 },
  ],
};

test('the sheet carries the match, without what was undone', () => {
  const html = scoresheetHtml(match, sheet);
  for (const text of ['Ana Prueba', 'Luis Ejemplo', '10/01/2027', '18:00', 'Gimnasio']) {
    assert.ok(html.includes(text), text);
  }
  // Names are text, never markup.
  assert.ok(html.includes('Halcones &#60;b&#62;'));
  assert.ok(!html.includes('Halcones <b>'));
  // Final score and winner come from the match.
  assert.match(html, /Marcador final<\/td><td class="c">5<\/td><td class="c">1</);
  assert.match(html, /Equipo ganador<\/b><span>Halcones/);
  // The voided basket is not on the running score: one three-pointer, by the home team.
  assert.equal(html.match(/class="three"/g)?.length, 1);
});

test('an unfinished match has no winner, and 3x3 has its own sheet', () => {
  const open = scoresheetHtml({ ...match, status: 'in_progress' }, sheet);
  assert.ok(open.includes('provisional'));
  assert.match(open, /Equipo ganador<\/b><span><\/span>/);

  const short = scoresheetHtml(match, { ...sheet, modality: '3x3' });
  assert.ok(short.includes('<th>U1</th>'));
  assert.ok(!short.includes('class="columns"'));
});

test('a match without captures comes out blank to fill in', () => {
  const html = scoresheetHtml(
    { ...match, status: 'scheduled', home_score: null, away_score: null },
    { ...sheet, events: [], attendance: [] },
  );
  assert.match(html, /Marcador final<\/td><td class="c"><\/td><td class="c"><\/td>/);
  assert.match(html, /Periodo 1<\/td><td class="c"><\/td>/);
});

test('the file is named after the match, without characters a phone may refuse', () => {
  const name = scoresheetFileName({ ...match, home_name: 'Peñón / "A"', away_name: 'Toros' });
  assert.equal(name, 'Hoja-Penon-A-Toros-2027-01-10.pdf');
});

test('on iOS every size is in pixels and no line is thinner than one', () => {
  const html = scoresheetHtml(match, sheet, true);
  assert.ok(!/\dvw/.test(html));
  assert.ok(html.includes('border: 1.00px solid'));
  assert.ok(!/ 0\.\d+px/.test(html));
  assert.ok(/\dvw/.test(scoresheetHtml(match, sheet)));
});
