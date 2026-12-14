import { heroName } from '../data/heroes';
import type { EngineContext } from './types';
import type { PickRecommendation } from './draft';
import { categorize } from './scoring';

const r = (n: number) => Math.round(n);

/** Plain-language reasons built only from the numbers the engine used. No ability claims. */
export function explainPick(rec: PickRecommendation, ctx: EngineContext): { why: string[]; whyNot: string[] } {
  const a = rec.best;
  const b = rec.alternative;
  const why: string[] = [];
  const whyNot: string[] = [];
  if (!b) return { why: [`Only one hero left to pick: ${heroName(a.heroId)}.`], whyNot };
  const an = heroName(a.heroId), bn = heroName(b.heroId);

  if (rec.tie) {
    why.push(`Too close to call on the numbers (${r(a.score)} vs ${r(b.score)}). Tie broken by ${rec.tieBreak}.`);
  }
  if (a.worst > b.worst) {
    why.push(`Better worst-case matchup: ${r(a.worst)} vs ${r(b.worst)} for ${bn}.`);
    whyNot.push(`Its worst matchup is lower (${r(b.worst)} vs ${r(a.worst)}).`);
  } else if (a.worst < b.worst) {
    whyNot.push(`Safer worst case (${r(b.worst)} vs ${r(a.worst)}), but it gives up average strength.`);
  }
  if (a.avg > b.avg) {
    why.push(`Higher average matchup: ${r(a.avg)} vs ${r(b.avg)}.`);
    whyNot.push(`Lower average matchup (${r(b.avg)} vs ${r(a.avg)}).`);
  }
  if (ctx.settings.mode === 'aggressive' && a.best > b.best) {
    why.push(`Higher ceiling: best case ${r(a.best)} vs ${r(b.best)}.`);
  }
  const fa = ctx.familiarity[a.heroId] ?? 3, fb = ctx.familiarity[b.heroId] ?? 3;
  if (fa > fb) {
    why.push(`More familiar to you (${fa}/5 vs ${fb}/5), worth ${a.familiarityAdj - b.familiarityAdj > 0 ? '+' : ''}${(a.familiarityAdj - b.familiarityAdj).toFixed(1)} points.`);
  } else if (fa < fb) {
    whyNot.push(`You know it better (${fb}/5 vs ${fa}/5), but not enough to outweigh the matchups.`);
  }
  const top = a.cells.filter((c) => !c.excluded).sort((x, y) => y.score - x.score)[0];
  if (top && top.score >= 54) why.push(`Strongest against ${heroName(top.them)} (${categorize(top.score).label.toLowerCase()}, ${r(top.score)}).`);
  if (!why.length) why.push('The two options are nearly identical on the available data.');
  if (!whyNot.length) whyNot.push('Equal or lower on every measure considered.');
  return { why, whyNot };
}
