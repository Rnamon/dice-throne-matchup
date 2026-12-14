import { describe, expect, it } from 'vitest';
import pkg from '../package.json';
import rawJson from '../src/data/winrates.json';
import { HEROES, HERO_BY_ID } from '../src/data/heroes';
import { observedEntries, heroRecord, pairWinRate, WINRATE_META } from '../src/data/winrates';
import { APP_VERSION, CHANGELOG } from '../src/data/changelog';
import { buildDb, getCell, SHRINKAGE_K, tierPrior } from '../src/engine/scoring';
import { validateMatchupDb } from '../src/engine/validate';
import type { EngineContext } from '../src/engine/types';

const raw = rawJson as unknown as { pairs: Array<[string, string, number, number, number, number]>; heroes: Record<string, number[]> };
const entries = observedEntries();
const ctx = (useTierPrior = true): EngineContext => ({
  db: buildDb(entries), overrides: {}, familiarity: {},
  settings: { mode: 'balanced', mirrorsAllowed: true, useTierPrior },
  heroTier: (id) => HERO_BY_ID[id]?.tier,
});

describe('imported win-rate data', () => {
  it('covers all 990 pairs once, with valid hero ids in alphabetical order', () => {
    expect(entries).toHaveLength(990);
    const keys = new Set(raw.pairs.map((p) => `${p[0]}|${p[1]}`));
    expect(keys.size).toBe(990);
    for (const [a, b] of raw.pairs) { expect(HERO_BY_ID[a]).toBeTruthy(); expect(HERO_BY_ID[b]).toBeTruthy(); expect(a < b).toBe(true); }
  });

  it('every pair adds up: games = winsA + winsB + ties', () => {
    for (const [, , g, wa, wb, t] of raw.pairs) expect(wa + wb + t).toBe(g);
  });

  it('hero totals match the pair totals (each game counts for two heroes)', () => {
    const games = raw.pairs.reduce((s, p) => s + p[2], 0);
    expect(games).toBe(WINRATE_META.rowsUsed);
    const heroGames = Object.values(raw.heroes).reduce((s, h) => s + h[0], 0);
    expect(heroGames).toBe(2 * games);
    expect(Object.keys(raw.heroes)).toHaveLength(HEROES.length);
  });

  it('is accepted by the same validator used for imports', () => {
    const r = validateMatchupDb({ schemaVersion: 1, databaseVersion: 't', lastResearchUpdate: null, matchups: entries });
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it('a tie counts as half a win and a hero record is a rate between 0 and 1', () => {
    expect(pairWinRate(6, 2, 10)).toBeCloseTo(0.7);
    for (const h of HEROES) { const r = heroRecord(h.id)!; expect(r.games).toBeGreaterThan(0); expect(r.winRate).toBeGreaterThan(0); expect(r.winRate).toBeLessThan(1); }
  });

  it('scores are reciprocal for every pair and pulled toward the data', () => {
    const c = ctx();
    for (const e of entries) {
      const ab = getCell(e.heroA, e.heroB, c); const ba = getCell(e.heroB, e.heroA, c);
      expect(ab.score + ba.score).toBeCloseTo(100, 6);
      expect(ab.origin).toBe('observed');
    }
  });

  it('shrinks toward the tier prior by exactly K phantom games', () => {
    const c = ctx();
    const e = entries.find((x) => (x.sampleSize ?? 0) >= 50)!;
    const prior = tierPrior(HERO_BY_ID[e.heroA].tier, HERO_BY_ID[e.heroB].tier)!;
    const n = e.sampleSize!;
    const expected = (n * e.observedWinRate! * 100 + SHRINKAGE_K * prior) / (n + SHRINKAGE_K);
    expect(getCell(e.heroA, e.heroB, c).score).toBeCloseTo(expected, 6);
    const neutral = (n * e.observedWinRate! * 100 + SHRINKAGE_K * 50) / (n + SHRINKAGE_K);
    expect(getCell(e.heroA, e.heroB, ctx(false)).score).toBeCloseTo(neutral, 6);
  });
});

describe('versioning', () => {
  it('package.json version 0.0.N matches the newest change-log entry 0.0N', () => {
    const patch = Number(pkg.version.split('.')[2]);
    expect(pkg.version.startsWith('0.0.')).toBe(true);
    expect(APP_VERSION).toBe(`0.${String(patch).padStart(2, '0')}`);
  });
  it('change log has unique versions, newest first, and notes for each', () => {
    expect(new Set(CHANGELOG.map((c) => c.version)).size).toBe(CHANGELOG.length);
    const nums = CHANGELOG.map((c) => Number(c.version));
    expect([...nums].sort((a, b) => b - a)).toEqual(nums);
    for (const c of CHANGELOG) expect(c.notes.length).toBeGreaterThan(0);
  });
});
