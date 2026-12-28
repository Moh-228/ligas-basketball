// Compares every saved reading with the hand-captured data. Costs nothing.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { compare } from './compare.ts';
import { derive, type RosterRow } from './derive.ts';
import { csv, data } from './files.ts';
import type { Format } from './schema.ts';

const sheets = csv('sheets.csv');
const roster = csv('roster.csv');
const truth = csv('truth-players.csv');
const totals = csv('truth-sheets.csv');

const escape = (text: unknown) =>
  String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const table = (head: string[], rows: unknown[][]) =>
  `<table><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${escape(c)}</td>`).join('')}</tr>`)
    .join('')}</table>`;
const percent = (part: number, whole: number) =>
  whole ? `${((100 * part) / whole).toFixed(1)} %` : '—';

const runs = existsSync(`${data}out`)
  ? readdirSync(`${data}out`, { withFileTypes: true }).filter((d) => d.isDirectory())
  : [];
const summary: unknown[][] = [];
const detail: string[] = [];
const lines = ['run,sheet,side,number,field,expected,got,outcome,flagged'];

for (const run of runs) {
  const total = { compared: 0, correct: 0, omitted: 0, invented: 0, errors: 0, flagged: 0 };
  let read = 0;
  let perfect = 0;
  let spent = 0;
  let time = 0;
  for (const sheet of sheets) {
    const file = `${data}out/${run.name}/${sheet.sheet}.json`;
    if (!existsSync(file)) continue;
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    const players = roster.filter((r) => r.sheet === sheet.sheet) as unknown as RosterRow[];
    const result = derive(saved.reading, players, sheet.format as Format);
    const scored = compare(
      result,
      truth.filter((r) => r.sheet === sheet.sheet),
      totals.find((r) => r.sheet === sheet.sheet),
    );
    spent += saved.cost;
    time += saved.seconds;
    detail.push(
      `<h2>${escape(run.name)} · ${escape(sheet.sheet)} (${escape(sheet.set)})</h2>`,
      `<img src="photos/${escape(sheet.sheet)}.jpg" alt="Hoja ${escape(sheet.sheet)}">`,
      '<h3>Avisos de las validaciones</h3>',
      table(['Equipo', 'Número', 'Tipo', 'Detalle'],
        result.issues.map((i) => [i.side ?? '', i.number ?? '', i.code, i.detail])),
    );
    if (scored.compared === 0) {
      detail.push('<p>Sin datos capturados a mano: no se compara.</p>');
      continue;
    }
    read += 1;
    if (scored.differences.length === 0) perfect += 1;
    total.compared += scored.compared;
    total.correct += scored.counts.correct;
    total.omitted += scored.counts.omitted;
    total.invented += scored.counts.invented;
    total.errors += scored.differences.length;
    total.flagged += scored.differences.filter((d) => d.flagged).length;
    detail.push(
      '<h3>Diferencias</h3>',
      table(['Equipo', 'Número', 'Campo', 'A mano', 'Modelo', 'Tipo', 'Avisado'],
        scored.differences.map((d) => [d.side, d.number, d.field, d.expected, d.got, d.outcome, d.flagged ? 'sí' : 'no'])),
    );
    for (const d of scored.differences) {
      lines.push([run.name, sheet.sheet, d.side, d.number, d.field, d.expected, d.got, d.outcome, d.flagged].join(','));
    }
  }
  summary.push([
    run.name,
    read,
    percent(total.correct, total.compared),
    percent(total.omitted, total.compared),
    percent(total.invented, total.compared),
    percent(total.flagged, total.errors),
    percent(perfect, read),
    `${spent.toFixed(3)} USD`,
    `${time.toFixed(0)} s`,
  ]);
}

writeFileSync(
  `${data}report.html`,
  `<!doctype html><meta charset="utf-8"><title>Prueba de lectura</title>
<style>body{font:14px sans-serif;margin:24px}table{border-collapse:collapse;margin-bottom:16px}
td,th{border:1px solid #ccc;padding:4px 8px;text-align:left}img{max-width:420px;display:block}</style>
<h1>Prueba de lectura</h1>
${table(['Corrida', 'Hojas comparadas', 'Campos correctos', 'Omitidos', 'Inventados', 'Errores avisados', 'Hojas perfectas', 'Costo', 'Tiempo'], summary)}
${detail.join('\n')}`,
);
writeFileSync(`${data}report.csv`, lines.join('\n'));
console.log(`${runs.length} corridas. Reporte: ${data}report.html`);
