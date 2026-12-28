// What the model returns: what is written on the sheet, not the statistics. Those
// are worked out in code from the running score, so they can be checked.
import { z } from 'zod';

const side = z.enum(['A', 'B']);
const confidence = z.enum(['high', 'medium', 'low']);

export const Reading = z.object({
  players: z.array(
    z.object({
      side,
      number: z.string().nullable(),
      name: z.string().nullable(),
      fouls: z.array(z.string()).describe('Foul marks as written, in order: P, P2, U2, T1, D...'),
      confidence,
    }),
  ),
  baskets: z.array(
    z.object({
      side,
      total: z.number().int().describe('The printed running score number of that row'),
      number: z.string().nullable().describe('Player number written beside it'),
      circled: z.boolean().describe('The player number has a circle around it'),
      confidence,
    }),
  ),
  periods: z.array(
    z.object({
      period: z.enum(['1', '2', '3', '4', 'extra', 'regular', 'overtime']),
      a: z.number().int().nullable(),
      b: z.number().int().nullable(),
    }),
  ),
  final_a: z.number().int().nullable(),
  final_b: z.number().int().nullable(),
  team_fouls: z.array(z.object({ side, marked_boxes: z.number().int().nullable() })),
  timeouts: z.array(z.object({ side, used: z.number().int().nullable() })),
});

export type Reading = z.infer<typeof Reading>;
export type Side = z.infer<typeof side>;
export type Format = '3x3' | '5x5';
