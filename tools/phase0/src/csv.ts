/** Small CSV reader for the files a person fills, also when saved from Excel. */
export function parseCsv(text: string): Record<string, string>[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((line) => line.trim());
  const [head, ...rows] = lines;
  if (!head) return [];
  const separator = head.includes(';') && !head.includes(',') ? ';' : ',';
  const cells = (line: string) => line.split(separator).map((cell) => cell.trim());
  const names = cells(head);
  return rows.map((line) => {
    const values = cells(line);
    return Object.fromEntries(names.map((name, i) => [name, values[i] ?? '']));
  });
}
