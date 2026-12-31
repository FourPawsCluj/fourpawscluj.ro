/** Tab separated files with a header line: read into objects, write back in the header's column order. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export const readTsv = (file) => (existsSync(file) ? parseTsv(readFileSync(file, 'utf8')) : { columns: [], rows: [] });

export function parseTsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const columns = (lines.shift() || '').split('\t');
  const rows = lines.map((line, i) => {
    const cells = line.split('\t');
    return { ...Object.fromEntries(columns.map((c, j) => [c, (cells[j] ?? '').trim()])), _line: i + 2, _cells: cells.length };
  });
  return { columns, rows };
}

export function writeTsv(file, columns, rows) {
  const clean = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ');
  writeFileSync(file, [columns.join('\t'), ...rows.map((r) => columns.map((c) => clean(r[c])).join('\t'))].join('\n') + '\n');
}
