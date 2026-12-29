// The match as a printable sheet, laid out like the FIBA 5x5 and 3x3 sheets.
// What the app does not record is left blank to be filled by hand.
// Sizes are written in vw (hundredths of the page width). Android prints them as
// they are; iOS needs them in pixels (see `forIos`).
import { activeEvents, isCoachFoul, type SheetEvent } from '../features/scoresheet.ts';
import type { Match, Sheet, SheetPlayer } from '../features/types.ts';
import { t } from '../i18n/es.ts';
import { paper } from '../theme/index.ts';
import { byJersey } from './validation.ts';

const p = t.pdf;

/** Names are typed by people, so nothing of theirs is read as markup. */
const escape = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const range = (count: number) => Array.from({ length: Math.max(0, count) }, (_, i) => i);

const periodColor = (period: number) =>
  period % 2 === 1 && period <= 3 ? paper.odd : paper.even;

const ink = (text: string, period: number) =>
  `<span style="color:${periodColor(period)}">${text}</span>`;

interface Basket {
  period: number;
  points: number;
  jersey: string;
  /** The team's score after it. */
  total: number;
}

function read(sheet: Sheet) {
  const events = activeEvents(sheet.events);
  const jersey = new Map(sheet.players.map((player) => [player.player_id, player.jersey]));
  const baskets = (team: string) => {
    let total = 0;
    return events
      .filter((event) => event.kind === 'score' && event.team_id === team)
      .map((event): Basket => {
        total += event.points ?? 0;
        return {
          period: event.period ?? 1,
          points: event.points ?? 0,
          jersey: (event.player_id && jersey.get(event.player_id)) || '',
          total,
        };
      });
  };
  const of = (team: string, kind: SheetEvent['kind']) =>
    events.filter((event) => event.kind === kind && event.team_id === team);
  /** The latest period with anything written. */
  const last = Math.max(1, ...events.map((event) => event.period ?? 1));
  return { events, baskets, of, last };
}

type Data = ReturnType<typeof read>;

const box = (content = '') => `<span class="box">${content}</span>`;
const line = (label: string, value = '') =>
  `<div class="line"><b>${label}</b><span>${value}</span></div>`;

/** Players of a team, those on the match first filled and the rest blank. */
function roster(sheet: Sheet, data: Data, team: string, rows: number) {
  const present = new Set(sheet.attendance);
  for (const event of data.events) if (event.player_id) present.add(event.player_id);
  const players = sheet.players
    .filter((player) => player.team_id === team)
    .sort((a, b) => byJersey(a.jersey, b.jersey));
  const blank: (SheetPlayer | undefined)[] = range(rows - players.length).map(() => undefined);
  return [...players, ...blank].map((player) => ({
    player,
    played: player ? present.has(player.player_id) : false,
    fouls: player
      ? data.events.filter(
          (event) => event.kind === 'foul' && event.player_id === player.player_id,
        )
      : [],
  }));
}

const foulText = (event: SheetEvent | undefined) =>
  event ? ink(event.foul_type ?? 'P', event.period ?? 1) : '';

function timeoutBoxes(data: Data, team: string, sheet: Sheet) {
  const used = data.of(team, 'timeout');
  const { periods } = sheet.rules;
  const group = (label: string, count: number, belongs: (period: number) => boolean) => {
    const own = used.filter((event) => belongs(event.period ?? 1));
    const boxes = range(Math.max(count, own.length))
      .map((i) => box(own[i] ? ink('X', own[i]!.period ?? 1) : ''))
      .join('');
    return `<div class="boxes"><i>${label}</i>${boxes}</div>`;
  };
  if (sheet.modality === '3x3') return group('', 1, () => true);
  return (
    group('1ª', 2, (period) => period <= periods / 2) +
    group('2ª', 3, (period) => period > periods / 2 && period <= periods) +
    group(p.overtimeShort, 3, (period) => period > periods)
  );
}

function teamFoulBoxes(data: Data, team: string, sheet: Sheet, finished: boolean) {
  const fouls = data.of(team, 'foul').filter((event) => !isCoachFoul(event.foul_type));
  if (sheet.modality === '3x3') {
    // Unsportsmanlike and disqualifying fouls take two boxes.
    const marks = fouls.flatMap((event) =>
      range(event.foul_type === 'U' || event.foul_type === 'D' ? 2 : 1).map(
        () => event.period ?? 1,
      ),
    );
    const boxes = range(10).map((i) => {
      const count = i === 9 ? Math.max(0, marks.length - 9) : 0;
      const mark = marks[i] === undefined ? '' : ink('X', marks[i]!);
      return `<span class="numbered"><i>${i === 9 ? '10+' : i + 1}</i>${box(count > 1 ? ink(`X${count}`, marks[9]!) : mark)}</span>`;
    });
    return `<div class="boxes">${boxes.join('')}</div>`;
  }
  const { periods } = sheet.rules;
  return range(periods)
    .map((i) => {
      const period = i + 1;
      // Overtime fouls continue the last period.
      const own = fouls.filter((event) => Math.min(event.period ?? 1, periods) === period);
      const over = finished || data.last > period;
      const boxes = range(4)
        .map((n) => box(own[n] ? ink('X', own[n]!.period ?? 1) : over ? ink('=', period) : ''))
        .join('');
      return `<div class="boxes"><i>${period}</i>${boxes}</div>`;
    })
    .join('');
}

function team5x5(sheet: Sheet, data: Data, side: 'home' | 'away', finished: boolean) {
  const team = sheet[side];
  const coach = data.of(team.id, 'foul').filter((event) => isCoachFoul(event.foul_type));
  const cells = (fouls: SheetEvent[]) =>
    range(5)
      .map((i) => `<td class="c">${foulText(fouls[i])}</td>`)
      .join('');
  const rows = roster(sheet, data, team.id, 12).map(
    ({ player, played, fouls }) => `<tr><td></td>
      <td class="name">${player ? escape(player.name) : ''}</td>
      <td class="c">${player ? escape(player.jersey) : ''}</td>
      <td class="c">${played ? 'X' : ''}</td>${cells(fouls)}</tr>`,
  );
  return `<section>
    <h2>${side === 'home' ? p.teamA : p.teamB}: ${escape(team.name)}</h2>
    <div class="marks">
      <div><b>${p.timeouts}</b>${timeoutBoxes(data, team.id, sheet)}</div>
      <div><b>${p.teamFouls}</b>${teamFoulBoxes(data, team.id, sheet, finished)}</div>
    </div>
    <table class="roster">
      <colgroup><col style="width:13%"><col><col style="width:9%"><col style="width:8%">${range(5)
        .map(() => '<col style="width:6.4%">')
        .join('')}</colgroup>
      <tr><th>${p.license}</th><th>${p.player}</th><th>${p.number}</th><th>${p.played}</th>
        <th colspan="5">${p.fouls}</th></tr>
      ${rows.join('')}
      <tr><td></td><td class="name" colspan="3">${p.coach}:</td>${cells(coach)}</tr>
      <tr><td></td><td class="name" colspan="3">${p.assistant}:</td>${cells([])}</tr>
    </table>
  </section>`;
}

/** A diagonal over a field goal, a dot over a free throw. Drawn, so it always prints. */
const mark = (basket: Basket) =>
  `<svg viewBox="0 0 10 10">${
    basket.points === 1
      ? `<circle cx="5" cy="5" r="2.2" fill="${periodColor(basket.period)}"/>`
      : `<path d="M1.5 8.5 L8.5 1.5" stroke="${periodColor(basket.period)}" stroke-width="1.2"/>`
  }</svg>`;

function runningScore(sheet: Sheet, data: Data, finished: boolean) {
  const sides = [sheet.home, sheet.away].map((team) => {
    const baskets = data.baskets(team.id);
    const byTotal = new Map(baskets.map((basket) => [basket.total, basket]));
    // Where each period closed, and where the game did.
    const ends = new Set<number>();
    baskets.forEach((basket, i) => {
      const next = baskets[i + 1];
      if (next ? next.period !== basket.period : finished || data.last > basket.period) {
        ends.add(basket.total);
      }
    });
    return { byTotal, ends, last: finished ? (baskets.at(-1)?.total ?? 0) : 0 };
  });
  const highest = Math.max(160, ...sides.flatMap((side) => [...side.byTotal.keys()]));
  const columns = Math.ceil(highest / 40);

  const cell = (side: (typeof sides)[number], total: number) => {
    const basket = side.byTotal.get(total);
    const number = basket
      ? `<span class="${basket.points === 3 ? 'three' : ''}" style="color:${periodColor(basket.period)}">${escape(basket.jersey)}</span>`
      : '';
    const score = `<span class="${side.ends.has(total) ? 'end' : ''}">${total}</span>`;
    const edge = side.last === total ? 'final' : side.ends.has(total) ? 'closed' : '';
    return {
      number: `<td class="c ${edge}">${number}</td>`,
      score: `<td class="c total ${edge}">${score}${basket ? mark(basket) : ''}</td>`,
    };
  };

  const tables = range(columns).map((column) => {
    const rows = range(40).map((i) => {
      const total = column * 40 + i + 1;
      const a = cell(sides[0]!, total);
      const b = cell(sides[1]!, total);
      return `<tr>${a.number}${a.score}${b.score}${b.number}</tr>`;
    });
    return `<table><tr><th></th><th>A</th><th>B</th><th></th></tr>${rows.join('')}</table>`;
  });
  return `<div class="running"><h2>${p.runningScore}</h2><div class="columns">${tables.join('')}</div></div>`;
}

/** Short list of numbers up to the winning score, as on the 3x3 sheet. */
function runningScore3x3(sheet: Sheet, data: Data, finished: boolean) {
  const sides = [sheet.home, sheet.away].map((team) => data.baskets(team.id));
  const highest = Math.max(23, ...sides.map((baskets) => baskets.at(-1)?.total ?? 0));
  const rows = range(highest).map((i) => {
    const total = i + 1;
    const [a, b] = sides.map((baskets) => {
      const basket = baskets.find((item) => item.total === total);
      const end = finished && baskets.at(-1)?.total === total;
      return `<td class="c total ${end ? 'final' : ''}"><span class="${basket?.points === 2 ? 'three' : ''}">${total}</span>${basket ? mark(basket) : ''}</td>
        <td class="c">${basket ? ink(escape(basket.jersey), basket.period) : ''}</td>`;
    });
    return `<tr>${a}${b}</tr>`;
  });
  return `<div class="running"><h2>${p.runningScore}</h2>
    <table><tr><th colspan="2">A</th><th colspan="2">B</th></tr>${rows.join('')}</table></div>`;
}

function team3x3(sheet: Sheet, data: Data, side: 'home' | 'away', finished: boolean) {
  const team = sheet[side];
  const rows = roster(sheet, data, team.id, 4).map(({ player, played, fouls }) => {
    const unsporting = fouls.filter((event) => event.foul_type === 'U');
    const disqualifying = fouls.find((event) => event.foul_type === 'D');
    return `<tr><td class="name">${player ? escape(player.name) : ''}</td>
      <td class="c">${player ? escape(player.jersey) : ''}</td>
      <td class="c">${played ? 'X' : ''}</td>
      <td class="c">${foulText(unsporting[0])}</td><td class="c">${foulText(unsporting[1])}</td>
      <td class="c">${foulText(disqualifying)}</td></tr>`;
  });
  return `<section>
    <h2>${side === 'home' ? p.teamA : p.teamB}: ${escape(team.name)}</h2>
    <div class="marks">
      <div><b>${p.timeouts}</b>${timeoutBoxes(data, team.id, sheet)}</div>
      <div><b>${p.teamFouls}</b>${teamFoulBoxes(data, team.id, sheet, finished)}</div>
    </div>
    <table class="roster">
      <colgroup><col><col style="width:11%"><col style="width:10%"><col style="width:8%"><col style="width:8%"><col style="width:8%"></colgroup>
      <tr><th>${p.player}</th><th>${p.number}</th><th>${p.played}</th><th>U1</th><th>U2</th><th>D</th></tr>
      ${rows.join('')}
    </table>
  </section>`;
}

function closing(match: Match, sheet: Sheet, data: Data, finished: boolean) {
  const three = sheet.modality === '3x3';
  const { periods } = sheet.rules;
  const written = data.events.length > 0;
  const points = (team: string, belongs: (period: number) => boolean) =>
    data
      .baskets(team)
      .filter((basket) => belongs(basket.period))
      .reduce((total, basket) => total + basket.points, 0);
  const parts: [string, (period: number) => boolean][] = [
    ...(three
      ? [[p.regulationScore, (period: number) => period <= periods] as [string, (n: number) => boolean]]
      : range(periods).map(
          (i): [string, (n: number) => boolean] => [p.period(i + 1), (period) => period === i + 1],
        )),
    [p.overtimeShort, (period) => period > periods],
  ];
  const rows = parts.map(([label, belongs]) => {
    // A period that has not been played stays blank.
    const shown = written && (finished || data.events.some((e) => belongs(e.period ?? 1)));
    const value = (team: string) => (shown ? String(points(team, belongs)) : '');
    return `<tr><td>${label}</td><td class="c">${value(sheet.home.id)}</td><td class="c">${value(sheet.away.id)}</td></tr>`;
  });
  // The official result, also for matches that were not scored on the sheet.
  const home = match.home_score ?? (written ? points(sheet.home.id, () => true) : null);
  const away = match.away_score ?? (written ? points(sheet.away.id, () => true) : null);
  const winner =
    finished && home !== null && away !== null && home !== away
      ? escape(home > away ? sheet.home.name : sheet.away.name)
      : '';
  const officials = three
    ? [p.scorer, p.timer, p.referee, p.captainProtest]
    : [p.scorer, p.assistant, p.timer, p.crewChief, p.umpire1, p.umpire2, p.captainProtest];
  return `<div class="closing">
    <table class="scores">
      <tr><th>${p.scores}</th><th>A</th><th>B</th></tr>
      ${rows.join('')}
      <tr class="strong"><td>${p.finalScore}</td><td class="c">${home ?? ''}</td><td class="c">${away ?? ''}</td></tr>
    </table>
    <div>
      ${line(p.winner, winner)}
      <div class="signatures">${officials.map((label) => line(label)).join('')}</div>
    </div>
  </div>`;
}

const styles = `
  @page { margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { width: 100vw; padding: 3vw; background: ${paper.page}; color: ${paper.ink};
    font-family: Helvetica, Arial, sans-serif; font-size: 1.35vw; line-height: 1.25; }
  h1 { font-size: 2.4vw; text-align: center; }
  h2 { font-size: 1.6vw; padding: 0.5vw 0.8vw; background: ${paper.shade}; border: 0.15vw solid ${paper.ink}; }
  .league { text-align: center; font-size: 1.6vw; }
  .note { text-align: center; font-weight: bold; margin-top: 0.4vw; }
  header .grid { display: grid; grid-template-columns: 1fr 1fr 1fr; column-gap: 2vw; margin: 1vw 0; }
  .line { display: flex; gap: 0.8vw; align-items: flex-end; min-height: 2.3vw; }
  .line b { white-space: nowrap; }
  .line span { flex: 1; border-bottom: 0.1vw solid ${paper.ink}; min-height: 1.7vw; }
  main { display: flex; gap: 2vw; align-items: flex-start; }
  .teams { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.8vw; }
  .marks { display: flex; justify-content: space-between; gap: 1vw; padding: 0.5vw 0.8vw;
    border: 0.1vw solid ${paper.ink}; border-top: 0; }
  .boxes { display: flex; align-items: center; gap: 0.3vw; margin-top: 0.3vw; }
  .boxes i { min-width: 2vw; font-style: normal; }
  .box { display: inline-flex; width: 2.1vw; height: 2.1vw; align-items: center; justify-content: center;
    border: 0.1vw solid ${paper.ink}; font-weight: bold; }
  .numbered { display: inline-flex; flex-direction: column; align-items: center; }
  .numbered i { min-width: 0; font-size: 1vw; }
  table { border-collapse: collapse; table-layout: fixed; width: 100%; }
  th, td { border: 0.1vw solid ${paper.ink}; height: 2.05vw; overflow: hidden; white-space: nowrap; line-height: 1.1; }
  th { font-size: 1.1vw; background: ${paper.shade}; }
  .roster td { height: 1.95vw; }
  td.name { padding-left: 0.6vw; text-overflow: ellipsis; }
  .c { text-align: center; font-weight: bold; }
  .running { width: 40vw; }
  .columns { display: flex; }
  .columns table { flex: 1; border: 0.2vw solid ${paper.ink}; }
  .running td { height: 1.95vw; font-size: 1.2vw; }
  .running td.total { position: relative; font-weight: normal; background: ${paper.shade}; }
  .total svg { position: absolute; left: 50%; top: 0; height: 100%; transform: translateX(-50%); }
  .three { display: inline-block; min-width: 1.9vw; line-height: 1.7vw; border: 0.15vw solid currentColor; border-radius: 50%; }
  .end { display: inline-block; min-width: 1.9vw; line-height: 1.7vw; border: 0.2vw solid ${paper.ink}; border-radius: 50%; }
  td.closed { border-bottom: 0.45vw solid ${paper.ink}; }
  td.final { border-bottom: 0.7vw double ${paper.ink}; }
  .closing { display: flex; gap: 2vw; margin-top: 1vw; }
  .closing > * { flex: 1; min-width: 0; }
  .signatures { display: grid; grid-template-columns: 1fr 1fr; column-gap: 1.5vw; }
  .signatures .line { min-height: 3vw; font-size: 1.15vw; }
  .scores td { padding: 0 0.6vw; height: 1.9vw; }
  .strong td { font-weight: bold; font-size: 1.7vw; height: 3vw; }
`;

/**
 * iOS lays the page out 1.25 times wider than the paper (612 -> 765 px) but keeps
 * vw on the narrower web view, so everything came out at 80 %. It also drops
 * borders thinner than a pixel. A little under 7.65 leaves room for those
 * thicker borders, so the sheet stays on one page.
 */
const iosUnit = 7.4;

const forIos = (css: string) =>
  `${css.replace(/([\d.]+)vw/g, (_, size: string) => `${Math.max(1, Number(size) * iosUnit).toFixed(2)}px`)}
  body { margin: 0 auto; }
`;

const day = (date: string | null) => (date ? date.split('-').reverse().join('/') : '');

/** Such as "Hoja-Halcones-Toros-2027-01-10.pdf": only what any phone accepts. */
export const scoresheetFileName = (match: Match) =>
  `${[p.fileName, match.home_name, match.away_name, match.local_date]
    .filter(Boolean)
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100)}.pdf`;

export function scoresheetHtml(match: Match, sheet: Sheet, ios = false) {
  const data = read(sheet);
  const finished = match.status === 'finished';
  const three = sheet.modality === '3x3';
  const team = three ? team3x3 : team5x5;
  const note =
    match.status === 'forfeit'
      ? p.forfeit
      : match.status === 'in_progress'
        ? p.provisional
        : '';
  const fields = [
    [p.competition, escape(match.competition_name)],
    [p.date, day(match.local_date)],
    [p.gameNumber, ''],
    [p.category, escape(`${match.category_name} · ${t.competition.branches[match.branch]}`)],
    [p.time, match.local_time?.slice(0, 5) ?? ''],
    [p.crewChief, ''],
    [p.teamA, escape(sheet.home.name)],
    [p.venue, escape(match.venue_name ?? '')],
    [p.umpire1, ''],
    [p.teamB, escape(sheet.away.name)],
    ['', ''],
    [p.umpire2, ''],
  ];
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${p.title}</title>
<style>${ios ? forIos(styles) : styles}</style>
</head>
<body>
  <header>
    <h1>${p.title.toUpperCase()} ${sheet.modality}</h1>
    <div class="league">${escape(match.league_name)}</div>
    ${note ? `<div class="note">${note}</div>` : ''}
    <div class="grid">${fields.map(([label, value]) => (label ? line(label, value) : '<div></div>')).join('')}</div>
  </header>
  <main>
    <div class="teams">${team(sheet, data, 'home', finished)}${team(sheet, data, 'away', finished)}</div>
    ${three ? runningScore3x3(sheet, data, finished) : runningScore(sheet, data, finished)}
  </main>
  ${closing(match, sheet, data, finished)}
</body>
</html>`;
}
