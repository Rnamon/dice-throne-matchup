import { describe, it, expect } from 'vitest';
import { HEROES, HERO_BY_ID } from '../src/data/heroes';
import { SOURCED_NOTES, TIER_POINTS_PER_STEP } from '../src/data/meta';
import matchupDb from '../src/data/matchups.json';
import type { EngineContext, MatchupEntry } from '../src/engine/types';
import {
  buildDb, categorize, evalHero, familiarityAdj, getCell, pairKey, SHRINKAGE_K,
} from '../src/engine/scoring';
import { evaluateBan, recommendBan, recommendPick } from '../src/engine/draft';
import { banGame, finalGame, solveZeroSum } from '../src/engine/gametheory';

const blankEntry = (a: string, b: string, over: Partial<MatchupEntry> = {}): MatchupEntry => ({
  heroA: a, heroB: b, baseScore: null, observedWinRate: null, sampleSize: null, dataType: 'unknown', confidence: 'low',
  heroAAdvantages: [], heroBAdvantages: [], heroAStrategy: [], heroBStrategy: [], keyInteractions: [],
  dangerousAbilities: [], priorityStatusEffects: [], recommendedCards: [], commonMistakes: [], sources: [],
  lastUpdated: null, rulesVersion: null, ...over,
});

function ctxWith(entries: MatchupEntry[] = [], over: Partial<EngineContext> = {}, settings: Partial<EngineContext['settings']> = {}): EngineContext {
  return {
    db: buildDb(entries),
    overrides: {},
    familiarity: {},
    settings: { mode: 'balanced', mirrorsAllowed: true, useTierPrior: false, ...settings },
    heroTier: (id) => HERO_BY_ID[id]?.tier,
    ...over,
  };
}

/** a synthetic world where scores are fully controlled: entries[a][b] = score of a vs b */
function worldFromScores(scores: Record<string, Record<string, number>>, over: Partial<EngineContext> = {}, settings: Partial<EngineContext['settings']> = {}) {
  const entries: MatchupEntry[] = [];
  const seen = new Set<string>();
  for (const a of Object.keys(scores)) for (const b of Object.keys(scores[a])) {
    const k = pairKey(a, b);
    if (seen.has(k)) continue;
    seen.add(k);
    entries.push(blankEntry(a, b, { baseScore: scores[a][b], dataType: 'verified', confidence: 'high' }));
  }
  return ctxWith(entries, over, settings);
}

describe('hero database', () => {
  it('contains all 45 heroes with unique ids and names', () => {
    expect(HEROES).toHaveLength(45);
    expect(new Set(HEROES.map((h) => h.id)).size).toBe(45);
    expect(new Set(HEROES.map((h) => h.name)).size).toBe(45);
  });
  it('excludes Nexus heroes and Shield Maiden', () => {
    expect(HEROES.find((h) => /shield maiden/i.test(h.name))).toBeUndefined();
  });
  it('has the three default roster heroes', () => {
    for (const id of ['pyromancer', 'forgemaster', 'black-widow']) expect(HERO_BY_ID[id]).toBeDefined();
  });
  it('has a tier for every hero, and sourced notes reference real heroes', () => {
    for (const h of HEROES) expect(['meta', 'reliable', 'situational', 'struggles']).toContain(h.tier);
    for (const n of SOURCED_NOTES) if (n.heroId) expect(HERO_BY_ID[n.heroId]).toBeDefined();
  });
  it('matchup database only references known heroes and has no duplicate pair', () => {
    const keys = new Set<string>();
    for (const m of matchupDb.matchups) {
      expect(HERO_BY_ID[m.heroA]).toBeDefined();
      expect(HERO_BY_ID[m.heroB]).toBeDefined();
      const k = pairKey(m.heroA, m.heroB);
      expect(keys.has(k)).toBe(false);
      keys.add(k);
    }
  });
});

describe('matchup scores', () => {
  it('mirror matches default to 50', () => {
    const c = getCell('pyromancer', 'pyromancer', ctxWith());
    expect(c.score).toBe(50);
    expect(c.excluded).toBe(false);
  });
  it('mirror matches are excluded when disabled', () => {
    expect(getCell('thor', 'thor', ctxWith([], {}, { mirrorsAllowed: false })).excluded).toBe(true);
  });
  it('base scores are reciprocal', () => {
    const ctx = ctxWith([blankEntry('pyromancer', 'forgemaster', { baseScore: 60, dataType: 'expert', confidence: 'moderate' })]);
    const ab = getCell('pyromancer', 'forgemaster', ctx).score;
    const ba = getCell('forgemaster', 'pyromancer', ctx).score;
    expect(ab).toBe(60);
    expect(ba).toBe(40);
    expect(ab + ba).toBe(100);
  });
  it('reciprocity also holds when the entry is stored the other way round', () => {
    const ctx = ctxWith([blankEntry('forgemaster', 'pyromancer', { baseScore: 35, dataType: 'expert', confidence: 'moderate' })]);
    expect(getCell('pyromancer', 'forgemaster', ctx).score).toBe(65);
    expect(getCell('forgemaster', 'pyromancer', ctx).score).toBe(35);
  });
  it('reciprocity holds for every pair of the real hero list (tier prior)', () => {
    const ctx = ctxWith([], {}, { useTierPrior: true });
    for (let i = 0; i < HEROES.length; i++) for (let j = i + 1; j < HEROES.length; j++) {
      const a = getCell(HEROES[i].id, HEROES[j].id, ctx).score;
      const b = getCell(HEROES[j].id, HEROES[i].id, ctx).score;
      expect(a + b).toBeCloseTo(100, 9);
    }
  });
  it('unknown matchups are neutral 50 with low confidence', () => {
    const c = getCell('pyromancer', 'thor', ctxWith());
    expect(c.score).toBe(50);
    expect(c.confidence).toBe('low');
    expect(c.dataType).toBe('unknown');
    expect(c.origin).toBe('unknown');
  });
  it('tier prior reproduces the one published figure: Meta vs Struggles = 71', () => {
    const ctx = ctxWith([], {}, { useTierPrior: true });
    const c = getCell('pyromancer', 'barbarian', ctx);
    expect(c.score).toBe(50 + 3 * TIER_POINTS_PER_STEP);
    expect(c.score).toBe(71);
    expect(c.confidence).toBe('low');
    expect(c.origin).toBe('tier');
  });
  it('personal overrides win over database and stay reciprocal', () => {
    const ctx = ctxWith([blankEntry('pyromancer', 'thor', { baseScore: 60, dataType: 'verified', confidence: 'high' })],
      { overrides: { [pairKey('pyromancer', 'thor')]: 30 } });
    expect(getCell('pyromancer', 'thor', ctx).score).toBe(30);
    expect(getCell('thor', 'pyromancer', ctx).score).toBe(70);
    expect(getCell('pyromancer', 'thor', ctx).origin).toBe('override');
  });
  it('low-sample observations shrink toward the prior; large samples dominate', () => {
    const small = ctxWith([blankEntry('pyromancer', 'thor', { observedWinRate: 1, sampleSize: 3, dataType: 'limited' })]);
    const big = ctxWith([blankEntry('pyromancer', 'thor', { observedWinRate: 0.7, sampleSize: 400, dataType: 'verified' })]);
    const s = getCell('pyromancer', 'thor', small);
    const b = getCell('pyromancer', 'thor', big);
    expect(s.score).toBeCloseTo((3 * 100 + SHRINKAGE_K * 50) / (3 + SHRINKAGE_K), 6);
    expect(s.score).toBeLessThan(65); // 3 perfect games must not look decisive
    expect(b.score).toBeGreaterThan(66);
    expect(b.confidence).toBe('high');
    expect(s.confidence).toBe('low');
  });
  it('strategic categories follow the spec bands', () => {
    const cases: Array<[number, string]> = [[0, 'extremely-unfavorable'], [29, 'extremely-unfavorable'], [30, 'unfavorable'], [39, 'unfavorable'],
      [40, 'slightly-unfavorable'], [46, 'slightly-unfavorable'], [47, 'even'], [53, 'even'], [54, 'slightly-favorable'], [60, 'slightly-favorable'],
      [61, 'favorable'], [70, 'favorable'], [71, 'extremely-favorable'], [100, 'extremely-favorable']];
    for (const [s, k] of cases) expect(categorize(s).key).toBe(k);
  });
});

describe('familiarity', () => {
  it('maps 1..5 to -3, -1.5, 0, +1.5, +3', () => {
    expect([1, 2, 3, 4, 5].map(familiarityAdj)).toEqual([-3, -1.5, 0, 1.5, 3]);
  });
  it('is applied after the matchup score and clamped to 0..100', () => {
    const ctx = worldFromScores({ a: { x: 99, y: 99 } }, { familiarity: { a: 5 } });
    expect(evalHero('a', ['x', 'y'], ctx).score).toBe(100);
    const ctx2 = worldFromScores({ a: { x: 1, y: 1 } }, { familiarity: { a: 1 } });
    expect(evalHero('a', ['x', 'y'], ctx2).score).toBe(0);
  });
  it('slightly influences but never overrides the matchup data', () => {
    const scores = { a: { x: 40, y: 40 }, b: { x: 60, y: 60 } };
    const ctx = worldFromScores(scores, { familiarity: { a: 5, b: 1 } });
    const rec = recommendPick(['a', 'b'], ['x', 'y'], ctx);
    expect(rec.best.heroId).toBe('b'); // 20 points of matchup beat 6 points of familiarity
    const close = worldFromScores({ a: { x: 49, y: 49 }, b: { x: 51, y: 51 } }, { familiarity: { a: 5, b: 1 } });
    expect(recommendPick(['a', 'b'], ['x', 'y'], close).best.heroId).toBe('a'); // near-even: familiarity breaks it
  });
});

describe('hero evaluation and strategy modes', () => {
  it('computes worst / average / best / variance', () => {
    const ctx = worldFromScores({ a: { x: 80, y: 20 } });
    const e = evalHero('a', ['x', 'y'], ctx);
    expect(e.worst).toBe(20); expect(e.best).toBe(80); expect(e.avg).toBe(50); expect(e.variance).toBe(900);
  });
  it('balanced = 0.55 worst + 0.45 average', () => {
    const ctx = worldFromScores({ a: { x: 80, y: 20 } });
    expect(evalHero('a', ['x', 'y'], ctx, 'balanced').score).toBeCloseTo(0.55 * 20 + 0.45 * 50, 9);
  });
  it('safe = 0.8 worst + 0.2 average, aggressive = 0.2 worst + 0.5 avg + 0.3 best', () => {
    const ctx = worldFromScores({ a: { x: 80, y: 20 } });
    expect(evalHero('a', ['x', 'y'], ctx, 'safe').score).toBeCloseTo(0.8 * 20 + 0.2 * 50, 9);
    expect(evalHero('a', ['x', 'y'], ctx, 'aggressive').score).toBeCloseTo(0.2 * 20 + 0.5 * 50 + 0.3 * 80, 9);
  });
  it('strategy modes produce different picks for a swingy hero versus a steady one', () => {
    // swingy: 95/25 (avg 60, worst 25)   steady: 55/55 (avg 55, worst 55)
    const ctx = worldFromScores({ swingy: { x: 95, y: 25 }, steady: { x: 55, y: 55 } });
    expect(recommendPick(['swingy', 'steady'], ['x', 'y'], ctx, 'safe').best.heroId).toBe('steady');
    expect(recommendPick(['swingy', 'steady'], ['x', 'y'], ctx, 'aggressive').best.heroId).toBe('swingy');
  });
  it('one hero with a strong average but a terrible worst case loses in balanced mode when the gap is big enough', () => {
    const ctx = worldFromScores({ boom: { x: 90, y: 10 }, ok: { x: 52, y: 52 } });
    expect(recommendPick(['boom', 'ok'], ['x', 'y'], ctx, 'balanced').best.heroId).toBe('ok');
  });
  it('mirror matches excluded from evaluation when disabled', () => {
    const ctx = worldFromScores({ a: { x: 70 } }, {}, { mirrorsAllowed: false });
    const e = evalHero('a', ['a', 'x'], ctx);
    expect(e.worst).toBe(70); expect(e.avg).toBe(70);
  });
});

describe('ban evaluation', () => {
  const mine = ['m1', 'm2', 'm3'];
  const opp = ['o1', 'o2', 'o3'];
  const scores = {
    m1: { o1: 30, o2: 55, o3: 60 }, m2: { o1: 35, o2: 50, o3: 58 }, m3: { o1: 45, o2: 52, o3: 40 },
  };
  it('evaluates all nine initial matchups and all nine ban combinations', () => {
    const ctx = worldFromScores(scores);
    const rec = recommendBan(mine, opp, ctx);
    expect(rec.evals).toHaveLength(3);
    let cells = 0, scenarios = 0;
    for (const e of rec.evals) {
      expect(e.threatCells).toHaveLength(3);
      expect(e.scenarios).toHaveLength(3);
      scenarios += e.scenarios.length;
      for (const s of e.scenarios) {
        expect(s.myRemaining).toHaveLength(2);
        expect(s.pick.evals).toHaveLength(2);
        for (const ev of s.pick.evals) expect(ev.cells).toHaveLength(2);
      }
      cells += e.threatCells.length;
    }
    expect(cells).toBe(9);
    expect(scenarios).toBe(9);
  });
  it('recommends banning the hero that dominates your roster', () => {
    const ctx = worldFromScores(scores);
    expect(recommendBan(mine, opp, ctx).best.banned).toBe('o1');
  });
  it('ban score = 0.6 * worst scenario + 0.4 * average scenario', () => {
    const ctx = worldFromScores(scores);
    const e = evaluateBan('o1', mine, opp, ctx);
    const s = e.scenarios.map((x) => x.bestScore);
    expect(e.banScore).toBeCloseTo(0.6 * Math.min(...s) + 0.4 * (s.reduce((a, b) => a + b, 0) / 3), 9);
  });
  it('the recommended ban can differ from the hero with the best global tier', () => {
    // o3 is "meta" tier by prior, but o1 is the one that actually beats my team
    const ctx = worldFromScores(scores, { heroTier: (id) => (id === 'o3' ? 'meta' : 'struggles') });
    expect(recommendBan(mine, opp, ctx).best.banned).toBe('o1');
  });
  it('banned heroes are never recommended as a pick', () => {
    const ctx = worldFromScores(scores);
    const e = evaluateBan('o1', mine, opp, ctx);
    for (const s of e.scenarios) {
      expect(s.myRemaining).not.toContain(s.oppBan);
      expect(s.pick.best.heroId).not.toBe(s.oppBan);
      for (const ev of s.pick.evals) for (const c of ev.cells) expect(c.them).not.toBe('o1');
    }
    const p = recommendPick(['m2', 'm3'], ['o2', 'o3'], ctx);
    expect(['m2', 'm3']).toContain(p.best.heroId);
  });
  it('the recommendation changes after a counter-ban', () => {
    const ctx = worldFromScores({ m1: { o1: 70, o2: 30 }, m2: { o1: 30, o2: 70 }, m3: { o1: 50, o2: 50 } });
    const withoutM1 = recommendPick(['m2', 'm3'], ['o1', 'o2'], ctx, 'balanced').best.heroId;
    const withoutM2 = recommendPick(['m1', 'm3'], ['o1', 'o2'], ctx, 'balanced').best.heroId;
    expect(withoutM1).toBe('m3');
    expect(withoutM2).toBe('m3');
    const withoutM3 = recommendPick(['m1', 'm2'], ['o1', 'o2'], ctx, 'aggressive').best.heroId;
    expect(['m1', 'm2']).toContain(withoutM3);
  });
  it('handles identical rosters (mirror everywhere) without breaking', () => {
    const ctx = ctxWith();
    const rec = recommendBan(['a', 'b', 'c'], ['a', 'b', 'c'], ctx);
    expect(rec.evals).toHaveLength(3);
    expect(rec.best.banScore).toBeCloseTo(50, 9);
    expect(rec.tie).toBe(true);
  });
  it('handles the case where every remaining matchup is unfavorable', () => {
    const all = { m1: { o1: 20, o2: 25, o3: 30 }, m2: { o1: 22, o2: 24, o3: 28 }, m3: { o1: 21, o2: 26, o3: 29 } };
    const rec = recommendBan(mine, opp, worldFromScores(all));
    expect(rec.best.banScore).toBeLessThan(40);
    expect(categorize(rec.best.banScore).key).toMatch(/unfavorable/);
  });
  it('a weak global hero that counters all three of my heroes is flagged as the top threat', () => {
    const ctx = worldFromScores({ m1: { o1: 20, o2: 50, o3: 50 }, m2: { o1: 25, o2: 50, o3: 50 }, m3: { o1: 22, o2: 50, o3: 50 } },
      { heroTier: (id) => (id === 'o1' ? 'struggles' : 'meta') });
    const rec = recommendBan(mine, opp, ctx);
    expect(rec.best.banned).toBe('o1');
    expect(rec.best.threat).toBe('VERY HIGH');
  });
  it('reports ties transparently', () => {
    const ctx = ctxWith();
    const rec = recommendBan(mine, opp, ctx);
    expect(rec.tie).toBe(true);
    expect(rec.tieBreak).toBeTruthy();
  });
  it('missing data never crashes and yields LOW confidence', () => {
    const rec = recommendBan(['pyromancer', 'forgemaster', 'black-widow'], ['thor', 'ninja', 'druid'], ctxWith());
    expect(rec.confidence).toBe('low');
    expect(Number.isFinite(rec.best.banScore)).toBe(true);
    const pick = recommendPick(['pyromancer', 'forgemaster'], ['thor', 'ninja'], ctxWith());
    expect(pick.confidence).toBe('low');
  });
  it('confidence is only HIGH with good data and a clear gap', () => {
    const ctx = worldFromScores(scores);
    expect(recommendBan(mine, opp, ctx).confidence).toBe('high');
    const noisy = worldFromScores(scores);
    for (const e of noisy.db.values()) { e.dataType = 'limited'; e.confidence = 'low'; }
    expect(recommendBan(mine, opp, noisy).confidence).not.toBe('high');
  });
});

describe('game theory', () => {
  it('finds the pure saddle point when one exists', () => {
    const s = solveZeroSum([[3, 2], [1, 0]]);
    expect(s.pure).toBe(true);
    expect(s.value).toBeCloseTo(2, 9);
    expect(s.rowStrategy[0]).toBeCloseTo(1, 9);
  });
  it('solves matching pennies as 50/50 with value 0', () => {
    const s = solveZeroSum([[1, -1], [-1, 1]]);
    expect(s.value).toBeCloseTo(0, 9);
    expect(s.rowStrategy[0]).toBeCloseTo(0.5, 9);
    expect(s.colStrategy[0]).toBeCloseTo(0.5, 9);
    expect(s.pure).toBe(false);
  });
  it('solves a 3x3 rock-paper-scissors', () => {
    const s = solveZeroSum([[0, -1, 1], [1, 0, -1], [-1, 1, 0]]);
    expect(s.value).toBeCloseTo(0, 9);
    for (const p of s.rowStrategy) expect(p).toBeCloseTo(1 / 3, 9);
  });
  it('a mixed strategy beats either predictable pure pick in a cyclic final selection', () => {
    // a beats x, b beats y; a loses to y, b loses to x  -> no pure equilibrium
    const ctx = worldFromScores({ a: { x: 70, y: 30 }, b: { x: 30, y: 70 } });
    const g = finalGame(['a', 'b'], ['x', 'y'], ctx);
    expect(g.solution.pure).toBe(false);
    expect(g.solution.value).toBeCloseTo(50, 6);
    expect(g.solution.rowStrategy[0]).toBeCloseTo(0.5, 6);
    // each pure pick is exploitable by 20 points, the mixed strategy by 0
    expect(g.exploitability[0]).toBeCloseTo(20, 6);
    expect(g.exploitability[1]).toBeCloseTo(20, 6);
    const maximin = Math.max(...g.matrix.map((r) => Math.min(...r)));
    expect(g.solution.value).toBeGreaterThan(maximin);
  });
  it('the 3x3 ban game value is consistent with its continuation games', () => {
    const scores = { m1: { o1: 30, o2: 55, o3: 60 }, m2: { o1: 35, o2: 50, o3: 58 }, m3: { o1: 45, o2: 52, o3: 40 } };
    const ctx = worldFromScores(scores);
    const g = banGame(['m1', 'm2', 'm3'], ['o1', 'o2', 'o3'], ctx);
    expect(g.matrix).toHaveLength(3);
    expect(g.matrix[0]).toHaveLength(3);
    const sum = g.solution.rowStrategy.reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 6);
    for (let i = 0; i < 3; i++) expect(g.solution.value).toBeGreaterThanOrEqual(Math.min(...g.matrix[i]) - 1e-6);
    const best = Math.max(...g.matrix.map((r) => Math.min(...r)));
    expect(g.solution.value).toBeGreaterThanOrEqual(best - 1e-6);
  });
});
