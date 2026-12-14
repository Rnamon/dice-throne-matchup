import type { SourceRef, Tier } from '../engine/types';

/** Every external fact used by the app is listed here with where it came from. */
export const META_SOURCE: SourceRef = {
  title: 'Dice Throne Academy - Current Meta ("Age of Vitality")',
  url: 'https://dtacademy.dev/meta',
  accessed: '2026-12-14',
  note: 'Tier list and one aggregate figure. The page carries no publication date and no sample sizes.',
};

export const TIER_LABEL: Record<Tier, string> = {
  meta: 'Meta',
  reliable: 'Reliable',
  situational: 'Situational',
  struggles: 'Struggles',
};

export const TIER_RANK: Record<Tier, number> = { meta: 3, reliable: 2, situational: 1, struggles: 0 };

/**
 * The only quantitative matchup figure in the source: when a Meta hero plays a Struggles hero
 * (3 tiers apart) the Struggles hero wins about 29% of games, i.e. the Meta hero is at ~71.
 * We spread that gap evenly: 71 = 50 + 3 * TIER_POINTS_PER_STEP  =>  7 points per tier step.
 * This is a coarse PRIOR, not matchup data. It is switched on/off in Settings and always shown as low confidence.
 */
export const TIER_POINTS_PER_STEP = 7;

export interface SourcedNote {
  heroId?: string;
  text: string;
  source: SourceRef;
}

/** Qualitative statements from the same article, kept verbatim in meaning and attributed. */
export const SOURCED_NOTES: SourcedNote[] = [
  { heroId: 'druid', text: 'Struggles against Meta heroes with strong defenses, because it lacks accessible undefendable damage.', source: META_SOURCE },
  { heroId: 'alchemist', text: 'Has no "terrible" matchups.', source: META_SOURCE },
  { heroId: 'shadow-thief', text: 'Described as "very good" against skilled players, but not broken without luck.', source: META_SOURCE },
  { heroId: 'gambit', text: 'Described as having one of the highest win rates in this age (no figure given); second only to Black Widow in the previous age.', source: META_SOURCE },
  { heroId: 'black-panther', text: 'Named as a niche counter into Raveness.', source: META_SOURCE },
  { text: 'Meta-tier heroes have very few bad matchups.', source: META_SOURCE },
];
