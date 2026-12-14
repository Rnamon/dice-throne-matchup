// Usage: node scripts/import-matches.mjs path/to/stats-matches.csv
// Aggregates the Dice Throne Academy match CSV into src/data/winrates.json (one record per hero pair).
// Rules: rows with a missing hero are skipped; mirror matches are skipped (a mirror is always 50);
// rows whose "winner" column contradicts the scores are skipped; ties count as half a win.
import { readFileSync, writeFileSync } from 'node:fs';

const NAME_FIX = { 'Spider-Man (Miles Morales)': 'Spider-Man' };
const slug = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const id = (n) => slug(NAME_FIX[n] ?? n);

function parseCsv(text) {
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = []; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

const file = process.argv[2];
if (!file) { console.error('Usage: node scripts/import-matches.mjs <stats-matches.csv>'); process.exit(1); }
const [head, ...body] = parseCsv(readFileSync(file, 'utf8').replace(/^﻿/, ''));
const col = Object.fromEntries(head.map((h, i) => [h.trim(), i]));
for (const need of ['date', 'hero1', 'hero2', 'score1', 'score2', 'winner']) {
  if (!(need in col)) { console.error(`Missing column "${need}". Found: ${head.join(', ')}`); process.exit(1); }
}

const pairs = new Map(); const heroes = new Map();
const skipped = { missingHero: 0, mirror: 0, contradiction: 0, badWinner: 0 };
let used = 0; let first = '9999'; let last = '0000';
for (const r of body) {
  const n1 = r[col.hero1]?.trim(); const n2 = r[col.hero2]?.trim();
  if (!n1 || !n2) { skipped.missingHero++; continue; }
  const h1 = id(n1); const h2 = id(n2);
  if (h1 === h2) { skipped.mirror++; continue; }
  const w = r[col.winner]?.trim();
  if (!['hero1', 'hero2', 'tie'].includes(w)) { skipped.badWinner++; continue; }
  const s1 = Number(r[col.score1]); const s2 = Number(r[col.score2]);
  if (w !== 'tie' && Number.isFinite(s1) && Number.isFinite(s2) && (w === 'hero1') !== (s1 > s2)) { skipped.contradiction++; continue; }
  used++;
  const d = r[col.date]?.trim(); if (d && d < first) first = d; if (d && d > last) last = d;
  const [a, b] = h1 < h2 ? [h1, h2] : [h2, h1];
  const aIsFirst = a === h1;
  const key = `${a}|${b}`;
  const p = pairs.get(key) ?? { a, b, games: 0, winsA: 0, winsB: 0, ties: 0 };
  p.games++;
  if (w === 'tie') p.ties++;
  else if ((w === 'hero1') === aIsFirst) p.winsA++; else p.winsB++;
  pairs.set(key, p);
  for (const [h, side] of [[h1, 'hero1'], [h2, 'hero2']]) {
    const t = heroes.get(h) ?? { games: 0, wins: 0, ties: 0 };
    t.games++; if (w === 'tie') t.ties++; else if (w === side) t.wins++;
    heroes.set(h, t);
  }
}
const out = {
  source: { title: 'Dice Throne Academy - match statistics (CSV export)', url: 'https://dtacademy.dev/stats' },
  importedOn: new Date().toISOString().slice(0, 10),
  firstMatch: first, lastMatch: last,
  rowsInFile: body.length, rowsUsed: used, skipped,
  pairs: [...pairs.values()].sort((x, y) => (x.a + x.b).localeCompare(y.a + y.b)).map((p) => [p.a, p.b, p.games, p.winsA, p.winsB, p.ties]),
  heroes: Object.fromEntries([...heroes.entries()].sort().map(([h, t]) => [h, [t.games, t.wins, t.ties]])),
};
writeFileSync(new URL('../src/data/winrates.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(`rows ${body.length}, used ${used}, skipped`, skipped, `pairs ${pairs.size}, heroes ${heroes.size}, ${first}..${last}`);
