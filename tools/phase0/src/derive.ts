// Statistics from a reading, and the checks a person would make on them.
import type { Format, Reading, Side } from './schema.ts';

export interface RosterRow {
  side: Side;
  number: string;
  name: string;
}

export interface PlayerStats extends RosterRow {
  made_1: number;
  made_2: number;
  made_3: number;
  points: number;
  /** 5x5: every foul. 3x3: the sheet only records unsportsmanlike ones. */
  fouls: number;
}

export interface Issue {
  side: Side | null;
  /** Set when it points at one player. */
  number?: string;
  code: 'gap' | 'unknown_number' | 'unreadable' | 'circle' | 'final' | 'periods' | 'low_confidence';
  detail: string;
}

const sides: Side[] = ['A', 'B'];
const isFoul = (mark: string) => /^(P|T|U|D|C|B)/i.test(mark.trim());

export function derive(reading: Reading, roster: RosterRow[], format: Format) {
  const issues: Issue[] = [];
  const stats = new Map<string, PlayerStats>(
    roster.map((row) => [
      `${row.side} ${row.number}`,
      { ...row, made_1: 0, made_2: 0, made_3: 0, points: 0, fouls: 0 },
    ]),
  );
  const most = format === '3x3' ? 2 : 3;
  const score: Record<Side, number> = { A: 0, B: 0 };

  for (const side of sides) {
    const rows = reading.baskets.filter((b) => b.side === side).sort((a, b) => a.total - b.total);
    let previous = 0;
    for (const basket of rows) {
      const value = basket.total - previous;
      previous = basket.total;
      const number = basket.number?.trim();
      if (value < 1 || value > most) {
        issues.push({ side, number, code: 'gap', detail: `salto de ${value} en ${basket.total}` });
        continue;
      }
      const player = number ? stats.get(`${side} ${number}`) : undefined;
      if (!player) {
        issues.push({
          side,
          code: number ? 'unknown_number' : 'unreadable',
          detail: `canasta en ${basket.total}: ${number ?? 'número ilegible'}`,
        });
        continue;
      }
      // The circle marks the longest shot: 2 points in 3x3, 3 in 5x5.
      if (basket.circled !== (value === most)) {
        issues.push({ side, number, code: 'circle', detail: `círculo y salto no cuadran en ${basket.total}` });
      }
      if (basket.confidence === 'low') {
        issues.push({ side, number, code: 'low_confidence', detail: `canasta en ${basket.total}` });
      }
      player[`made_${value as 1 | 2 | 3}`] += 1;
      player.points += value;
    }
    score[side] = previous;

    const final = side === 'A' ? reading.final_a : reading.final_b;
    if (final !== null && final !== previous) {
      issues.push({ side, code: 'final', detail: `marcador progresivo ${previous}, final ${final}` });
    }
    // 3x3 writes the score after regular time, not one score per period.
    const parts = reading.periods.filter((p) => format === '5x5' && p.period !== 'overtime');
    const values = parts.map((p) => (side === 'A' ? p.a : p.b));
    const sum = values.reduce<number>((total, v) => total + (v ?? 0), 0);
    if (final !== null && parts.length > 0 && sum !== final) {
      issues.push({ side, code: 'periods', detail: `parciales suman ${sum}, final ${final}` });
    }
  }

  for (const read of reading.players) {
    const number = read.number?.trim();
    const player = number ? stats.get(`${read.side} ${number}`) : undefined;
    if (!player) {
      issues.push({ side: read.side, code: 'unknown_number', detail: `jugador ${number ?? '?'}` });
      continue;
    }
    player.fouls = read.fouls.filter(isFoul).length;
    if (read.confidence === 'low') {
      issues.push({ side: read.side, number, code: 'low_confidence', detail: 'fila del jugador' });
    }
  }

  return { players: [...stats.values()], score, issues };
}
