import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseCsv } from './csv.ts';

export const root = fileURLToPath(new URL('..', import.meta.url));
export const data = `${root}data/`;

export const csv = (name: string) =>
  existsSync(data + name) ? parseCsv(readFileSync(data + name, 'utf8')) : [];
