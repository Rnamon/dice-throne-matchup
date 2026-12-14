import type {
  CellScore, Confidence, DataType, EngineContext, HeroId, MatchupEntry, Mode, Tier,
} from './types';
import { TIER_POINTS_PER_STEP, TIER_RANK } from '../data/meta';

/** Weight of the prior when shrinking an observed win rate (equivalent to this many "phantom" games). */
export const SHRINKAGE_K = 25;
/** Sample sizes at which observed data is called LIMITED / VERIFIED. */
export const LIMITED_MIN_GAMES = 1;
export const VERIFIED_MIN_GAMES = 100;

export const clamp = (n: number, lo = 0, hi = 100): number => Math.min(hi, Math.max(lo, n));

/** Unordered key for a pair of heroes. */
export const pairKey = (a: HeroId, b: HeroId): string => (a <= b ? `${a}|${b}` : `${b}|${a}`);

export function buildDb(entries: MatchupEntry[]): Map<string, MatchupEntry> {
  const m = new Map<string, MatchupEntry>();
  for (const e of entries) m.set(pairKey(e.heroA, e.heroB), e);
  return m;
}

/** Familiarity adjustment, applied AFTER the base matchup score. */
export function familiarityAdj(f: number | undefined): number {
  switch (Math.round(f ?? 3)) {
    case 1: return -3;
    case 2: return -1.5;
    case 4: return 1.5;
    case 5: return 3;
    default: return 0;
  }
}

export interface Category {
  key: 'extremely-unfavorable' | 'unfavorable' | 'slightly-unfavorable' | 'even' | 'slightly-favorable' | 'favorable' | 'extremely-favorable';
  label: string;
  short: string;
}

/** Strategic rating bands from the spec. Scores are rounded to an integer first. */
export function categorize(score: number): Category {
  const s = Math.round(score);
  if (s <= 29) return { key: 'extremely-unfavorable', label: 'EXTREMELY UNFAVORABLE', short: 'XUNF' };
  if (s <= 39) return { key: 'unfavorable', label: 'UNFAVORABLE', short: 'UNF' };
  if (s <= 46) return { key: 'slightly-unfavorable', label: 'SLIGHTLY UNFAVORABLE', short: 'SUNF' };
  if (s <= 53) return { key: 'even', label: 'EVEN', short: 'EVEN' };
  if (s <= 60) return { key: 'slightly-favorable', label: 'SLIGHTLY FAVORABLE', short: 'SFAV' };
  if (s <= 70) return { key: 'favorable', label: 'FAVORABLE', short: 'FAV' };
  return { key: 'extremely-favorable', label: 'EXTREMELY FAVORABLE', short: 'XFAV' };
}

/** Coarse prior from the published tier list: 7 points per tier step, 71 for Meta vs Struggles. */
export function tierPrior(a: Tier | undefined, b: Tier | undefined): number | null {
  if (!a || !b) return null;
  return clamp(50 + TIER_POINTS_PER_STEP * (TIER_RANK[a] - TIER_RANK[b]));
}

export function confidenceFromSample(n: number | null | undefined): Confidence {
  if (!n || n < 10) return 'low';
  if (n < VERIFIED_MIN_GAMES) return 'moderate';
  return 'high';
}

export function dataTypeFromSample(n: number | null | undefined): DataType {
  if (!n || n < LIMITED_MIN_GAMES) return 'unknown';
  return n >= VERIFIED_MIN_GAMES ? 'verified' : 'limited';
}

/**
 * Score of `me` against `them` (0-100, 50 = even), plus how trustworthy that number is.
 *
 * Precedence: personal override > researched base score / observed win rate (shrunk toward a prior)
 *             > tier prior (if enabled) > neutral 50 flagged UNKNOWN.
 * Reciprocity: the score is stored once per unordered pair; the reverse view is 100 - score.
 */
export function getCell(me: HeroId, them: HeroId, ctx: EngineContext): CellScore {
  if (me === them) {
    return {
      me, them, score: 50, dataType: 'verified', confidence: 'high', origin: 'mirror', sampleSize: null,
      excluded: !ctx.settings.mirrorsAllowed,
    };
  }
  const key = pairKey(me, them);
  const flip = me > them; // stored view = alphabetically first id
  const view = (s: number) => (flip ? 100 - s : s);

  const ov = ctx.overrides[key];
  const entry = ctx.db.get(key);
  const entryFlip = entry ? entry.heroA !== me : false;
  const entryView = (s: number) => (entryFlip ? 100 - s : s);

  if (typeof ov === 'number') {
    return {
      me, them, score: clamp(view(ov)), dataType: entry?.dataType ?? 'expert',
      confidence: 'moderate', origin: 'override', sampleSize: entry?.sampleSize ?? null,
    };
  }

  const prior = ctx.settings.useTierPrior ? tierPrior(ctx.heroTier(me), ctx.heroTier(them)) : null;

  if (entry) {
    const n = entry.sampleSize ?? 0;
    const hasObs = entry.observedWinRate !== null && n > 0;
    const hasBase = entry.baseScore !== null;
    if (hasObs) {
      const obs = entryView(entry.observedWinRate! * 100);
      const anchor = hasBase ? entryView(entry.baseScore!) : prior ?? 50;
      const shrunk = (n * obs + SHRINKAGE_K * anchor) / (n + SHRINKAGE_K);
      return {
        me, them, score: clamp(shrunk), dataType: entry.dataType !== 'unknown' ? entry.dataType : dataTypeFromSample(n),
        confidence: confidenceFromSample(n), origin: 'observed', sampleSize: n,
      };
    }
    if (hasBase) {
      return {
        me, them, score: clamp(entryView(entry.baseScore!)), dataType: entry.dataType === 'unknown' ? 'expert' : entry.dataType,
        confidence: entry.confidence, origin: 'database', sampleSize: entry.sampleSize,
      };
    }
  }

  if (prior !== null) {
    return { me, them, score: prior, dataType: 'unknown', confidence: 'low', origin: 'tier', sampleSize: null };
  }
  return { me, them, score: 50, dataType: 'unknown', confidence: 'low', origin: 'unknown', sampleSize: null };
}

/** How much to trust one cell, 0..1. Used to turn cell data into a recommendation confidence. */
export function cellQuality(c: CellScore): number {
  if (c.origin === 'mirror') return 1;
  if (c.origin === 'override') return 0.6;
  if (c.origin === 'tier') return 0.2;
  if (c.origin === 'unknown') return 0;
  switch (c.dataType) {
    case 'verified': return 1;
    case 'limited': return 0.7;
    case 'expert': return 0.5;
    default: return 0.1;
  }
}

export interface HeroEval {
  heroId: HeroId;
  cells: CellScore[];
  worst: number;
  avg: number;
  best: number;
  variance: number;
  familiarityAdj: number;
  /** final strategic score after mode weighting + familiarity, clamped 0..100 */
  score: number;
}

export const MODE_WEIGHTS: Record<Mode, { worst: number; avg: number; best: number }> = {
  safe: { worst: 0.8, avg: 0.2, best: 0 },
  balanced: { worst: 0.55, avg: 0.45, best: 0 },
  aggressive: { worst: 0.2, avg: 0.5, best: 0.3 },
};

/** Evaluate one of my heroes against the opposing heroes still in play. */
export function evalHero(me: HeroId, remainingOpp: HeroId[], ctx: EngineContext, mode: Mode = ctx.settings.mode): HeroEval {
  const all = remainingOpp.map((t) => getCell(me, t, ctx));
  const live = all.filter((c) => !c.excluded);
  const scores = live.length ? live.map((c) => c.score) : [50];
  const worst = Math.min(...scores);
  const best = Math.max(...scores);
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
  const variance = scores.reduce((a, b) => a + (b - avg) ** 2, 0) / scores.length;
  const adj = familiarityAdj(ctx.familiarity[me]);
  const w = MODE_WEIGHTS[mode];
  const score = clamp(w.worst * worst + w.avg * avg + w.best * best + adj);
  return { heroId: me, cells: all, worst, avg, best, variance, familiarityAdj: adj, score };
}
