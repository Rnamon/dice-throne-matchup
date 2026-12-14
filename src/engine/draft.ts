import type { CellScore, Confidence, EngineContext, HeroId, Mode } from './types';
import { cellQuality, categorize, evalHero, getCell, type HeroEval } from './scoring';

export const TIE_EPSILON = 0.5;
/** average data quality needed for HIGH confidence (mostly VERIFIED data) and below which confidence is forced LOW */
export const HIGH_QUALITY = 0.85;
export const LOW_QUALITY = 0.3;

/** ---------- final pick (2 vs 2) ---------- */

export interface PickRecommendation {
  evals: HeroEval[]; // sorted best first
  best: HeroEval;
  alternative: HeroEval | null;
  tie: boolean;
  confidence: Confidence;
  tieBreak?: string;
}

/** Sort heroes by score; ties (within TIE_EPSILON) are broken by worst case, then familiarity, then name, and reported. */
function rankEvals(evals: HeroEval[], ctx: EngineContext): { sorted: HeroEval[]; tie: boolean; tieBreak?: string } {
  const sorted = [...evals].sort((a, b) => {
    if (Math.abs(a.score - b.score) > TIE_EPSILON) return b.score - a.score;
    if (a.worst !== b.worst) return b.worst - a.worst;
    const fa = ctx.familiarity[a.heroId] ?? 3, fb = ctx.familiarity[b.heroId] ?? 3;
    if (fa !== fb) return fb - fa;
    return a.heroId < b.heroId ? -1 : 1;
  });
  let tie = false;
  let tieBreak: string | undefined;
  if (sorted.length > 1 && Math.abs(sorted[0].score - sorted[1].score) <= TIE_EPSILON) {
    tie = true;
    const [a, b] = sorted;
    tieBreak = a.worst !== b.worst ? 'higher worst-case matchup'
      : (ctx.familiarity[a.heroId] ?? 3) !== (ctx.familiarity[b.heroId] ?? 3) ? 'higher personal familiarity'
      : 'alphabetical order (no real difference)';
  }
  return { sorted, tie, tieBreak };
}

export function recommendationConfidence(cells: CellScore[], gap: number): Confidence {
  const live = cells.filter((c) => !c.excluded);
  const quality = live.length ? live.reduce((s, c) => s + cellQuality(c), 0) / live.length : 0;
  if (quality < LOW_QUALITY) return 'low'; // mostly priors / unknown data can never be more than LOW
  if (quality >= HIGH_QUALITY && gap >= 4) return 'high';
  if (gap < 1.5) return 'low';
  return 'moderate';
}

export function recommendPick(myTwo: HeroId[], oppTwo: HeroId[], ctx: EngineContext, mode: Mode = ctx.settings.mode): PickRecommendation {
  const evals = myTwo.map((h) => evalHero(h, oppTwo, ctx, mode));
  const { sorted, tie, tieBreak } = rankEvals(evals, ctx);
  const gap = sorted.length > 1 ? sorted[0].score - sorted[1].score : 0;
  const cells = sorted.flatMap((e) => e.cells);
  return {
    evals: sorted, best: sorted[0], alternative: sorted[1] ?? null, tie, tieBreak,
    confidence: recommendationConfidence(cells, gap),
  };
}

/** ---------- ban recommendation (3 vs 3) ---------- */

export interface BanScenario {
  /** which of MY heroes the opponent bans in this scenario */
  oppBan: HeroId;
  myRemaining: HeroId[];
  pick: PickRecommendation;
  bestScore: number;
}

export interface BanEval {
  /** the opposing hero I would ban */
  banned: HeroId;
  remainingOpp: HeroId[];
  scenarios: BanScenario[]; // always 3 (one per possible opponent ban)
  worstScenario: number;
  avgScenario: number;
  bestScenario: number;
  banScore: number;
  /** the opponent ban that hurts me most (potential counter-ban) */
  counterBan: HeroId;
  threat: 'LOW' | 'MODERATE' | 'HIGH' | 'VERY HIGH';
  /** average strategic matchup of this opposing hero vs my three (opponent's point of view) */
  threatScore: number;
  /** what this hero scores against each of my heroes, from the opponent's point of view */
  threatCells: CellScore[];
  reasons: string[];
  quality: number;
}

export interface BanRecommendation {
  evals: BanEval[]; // best first
  best: BanEval;
  tie: boolean;
  tieBreak?: string;
  confidence: Confidence;
}

export const BAN_WEIGHT_WORST = 0.6;
export const BAN_WEIGHT_AVG = 0.4;

function threatLevel(score: number): BanEval['threat'] {
  if (score >= 61) return 'VERY HIGH';
  if (score >= 54) return 'HIGH';
  if (score >= 47) return 'MODERATE';
  return 'LOW';
}

export function evaluateBan(banned: HeroId, mine: HeroId[], opp: HeroId[], ctx: EngineContext, mode: Mode = ctx.settings.mode): BanEval {
  const remainingOpp = opp.filter((h) => h !== banned);
  const scenarios: BanScenario[] = mine.map((x) => {
    const myRemaining = mine.filter((h) => h !== x);
    const pick = recommendPick(myRemaining, remainingOpp, ctx, mode);
    return { oppBan: x, myRemaining, pick, bestScore: pick.best.score };
  });
  const scores = scenarios.map((s) => s.bestScore);
  const worstScenario = Math.min(...scores);
  const bestScenario = Math.max(...scores);
  const avgScenario = scores.reduce((a, b) => a + b, 0) / scores.length;
  const banScore = BAN_WEIGHT_WORST * worstScenario + BAN_WEIGHT_AVG * avgScenario;
  const counter = scenarios.reduce((m, s) => (s.bestScore < m.bestScore ? s : m), scenarios[0]);

  // threat: how well the banned hero does against my whole roster (opponent's view of each pairing)
  const threatCells = mine.map((m) => getCell(banned, m, ctx));
  const threatLive = threatCells.filter((c) => !c.excluded);
  const threatScore = threatLive.length ? threatLive.reduce((s, c) => s + c.score, 0) / threatLive.length : 50;

  const allCells = scenarios.flatMap((s) => s.pick.evals.flatMap((e) => e.cells));
  const live = allCells.filter((c) => !c.excluded);
  const quality = live.length ? live.reduce((s, c) => s + cellQuality(c), 0) / live.length : 0;

  return {
    banned, remainingOpp, scenarios, worstScenario, avgScenario, bestScenario, banScore,
    counterBan: counter.oppBan, threat: threatLevel(threatScore), threatScore, threatCells, reasons: [], quality,
  };
}

import { heroName } from '../data/heroes';

function describeReasons(e: BanEval, all: BanEval[], mine: HeroId[]): string[] {
  const out: string[] = [];
  const strongAgainst = e.threatCells.filter((c) => !c.excluded && c.score >= 54);
  if (strongAgainst.length) {
    out.push(`Rated ${strongAgainst.length === mine.length ? 'in its favour against all of your heroes' : `in its favour against ${strongAgainst.length} of your ${mine.length} heroes`}: ${strongAgainst.map((c) => `${heroName(c.them)} (${Math.round(c.score)})`).join(', ')}.`);
  } else {
    const worstFor = [...e.threatCells].filter((c) => !c.excluded).sort((a, b) => b.score - a.score)[0];
    if (worstFor) out.push(`Not rated above even against any of your heroes (best for it: ${heroName(worstFor.them)}, ${Math.round(worstFor.score)}).`);
  }
  const worst = e.scenarios.reduce((m, s) => (s.bestScore < m.bestScore ? s : m), e.scenarios[0]);
  out.push(`If the opponent counters by banning ${heroName(worst.oppBan)}, your best remaining pick is ${heroName(worst.pick.best.heroId)} at ${Math.round(worst.bestScore)}.`);
  const others = all.filter((o) => o.banned !== e.banned);
  const beaten = others.filter((o) => e.banScore > o.banScore);
  if (beaten.length === others.length && others.length) {
    out.push(`Leaves a stronger worst-case position than banning either alternative.`);
  } else if (beaten.length === 0 && others.length) {
    out.push(`Leaves a weaker overall position than the other bans.`);
  }
  if (e.quality < LOW_QUALITY) out.push('Based mostly on tier-list priors, not matchup data. Treat as a rough guide.');
  return out;
}

export function recommendBan(mine: HeroId[], opp: HeroId[], ctx: EngineContext, mode: Mode = ctx.settings.mode): BanRecommendation {
  const raw = opp.map((b) => evaluateBan(b, mine, opp, ctx, mode));
  const sorted = [...raw].sort((a, b) => {
    if (Math.abs(a.banScore - b.banScore) > TIE_EPSILON) return b.banScore - a.banScore;
    if (a.worstScenario !== b.worstScenario) return b.worstScenario - a.worstScenario;
    if (a.threatScore !== b.threatScore) return b.threatScore - a.threatScore;
    return a.banned < b.banned ? -1 : 1;
  });
  for (const e of sorted) e.reasons = describeReasons(e, sorted, mine);
  const tie = sorted.length > 1 && Math.abs(sorted[0].banScore - sorted[1].banScore) <= TIE_EPSILON;
  const gap = sorted.length > 1 ? sorted[0].banScore - sorted[1].banScore : 0;
  const q = sorted[0].quality;
  let confidence: Confidence;
  if (q < LOW_QUALITY) confidence = 'low';
  else if (q >= HIGH_QUALITY && gap >= 4) confidence = 'high';
  else if (gap < 1.5) confidence = 'low';
  else confidence = 'moderate';
  const tieBreak = tie ? (sorted[0].worstScenario !== sorted[1].worstScenario ? 'better worst-case scenario' : 'higher threat to your roster') : undefined;
  return { evals: sorted, best: sorted[0], tie, tieBreak, confidence };
}

export { categorize };
