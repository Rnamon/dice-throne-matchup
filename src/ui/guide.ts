import type { EngineContext, HeroId, MatchupEntry, SideGuide, SourceRef } from '../engine/types';
import { pairKey } from '../engine/scoring';

export interface MatchupGuide {
  entry: MatchupEntry | undefined;
  mine: SideGuide;
  theirs: SideGuide;
  myAdvantages: string[];
  theirAdvantages: string[];
  myStrategy: string[];
  theirStrategy: string[];
  keyInteractions: string[];
  dangerous: string[];
  statuses: string[];
  cards: string[];
  mistakes: string[];
  sources: SourceRef[];
  hasContent: boolean;
}

/** The researched guide for "me versus them", oriented to my side. Everything missing stays empty: nothing is invented. */
export function guideFor(me: HeroId, them: HeroId, ctx: EngineContext): MatchupGuide {
  const entry = ctx.db.get(pairKey(me, them));
  const mineIsA = entry ? entry.heroA === me : true;
  const mine = (mineIsA ? entry?.guideA : entry?.guideB) ?? {};
  const theirs = (mineIsA ? entry?.guideB : entry?.guideA) ?? {};
  const g: MatchupGuide = {
    entry, mine, theirs,
    myAdvantages: (mineIsA ? entry?.heroAAdvantages : entry?.heroBAdvantages) ?? [],
    theirAdvantages: (mineIsA ? entry?.heroBAdvantages : entry?.heroAAdvantages) ?? [],
    myStrategy: (mineIsA ? entry?.heroAStrategy : entry?.heroBStrategy) ?? [],
    theirStrategy: (mineIsA ? entry?.heroBStrategy : entry?.heroAStrategy) ?? [],
    keyInteractions: entry?.keyInteractions ?? [],
    dangerous: entry?.dangerousAbilities ?? [],
    statuses: entry?.priorityStatusEffects ?? [],
    cards: entry?.recommendedCards ?? [],
    mistakes: entry?.commonMistakes ?? [],
    sources: entry?.sources ?? [],
    hasContent: false,
  };
  g.hasContent = [g.myAdvantages, g.theirAdvantages, g.myStrategy, g.theirStrategy, g.keyInteractions, g.dangerous, g.statuses, g.cards, g.mistakes].some((a) => a.length > 0)
    || Object.values(mine).some((v) => (Array.isArray(v) ? v.length : !!v));
  return g;
}
