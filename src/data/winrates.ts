import raw from './winrates.json';
import type { MatchupEntry, SourceRef } from '../engine/types';
import { dataTypeFromSample, confidenceFromSample } from '../engine/scoring';
import { emptyEntry } from '../engine/validate';

/** Aggregated match results (see scripts/import-matches.mjs). Pair = [heroA, heroB (alphabetical ids), games, winsA, winsB, ties]. */
interface WinrateFile {
  source: SourceRef;
  importedOn: string;
  firstMatch: string;
  lastMatch: string;
  rowsInFile: number;
  rowsUsed: number;
  skipped: Record<string, number>;
  pairs: Array<[string, string, number, number, number, number]>;
  heroes: Record<string, [number, number, number]>;
}
const W = raw as unknown as WinrateFile;

export const WINRATE_META = {
  source: W.source,
  importedOn: W.importedOn,
  firstMatch: W.firstMatch,
  lastMatch: W.lastMatch,
  rowsInFile: W.rowsInFile,
  rowsUsed: W.rowsUsed,
  skipped: W.skipped,
  pairCount: W.pairs.length,
};

/** Observed win rate of A against B counts a tie as half a win. */
export function pairWinRate(winsA: number, ties: number, games: number): number {
  return games > 0 ? (winsA + ties / 2) / games : 0.5;
}

/** One MatchupEntry per recorded pair, carrying only observed data (no invented text). */
export function observedEntries(): MatchupEntry[] {
  return W.pairs.map(([a, b, games, winsA, , ties]) => ({
    ...emptyEntry(a, b),
    observedWinRate: pairWinRate(winsA, ties, games),
    sampleSize: games,
    dataType: dataTypeFromSample(games),
    confidence: confidenceFromSample(games),
    sources: [{ ...W.source, accessed: W.importedOn, note: `${games} recorded games, ${W.firstMatch} to ${W.lastMatch}` }],
    lastUpdated: W.importedOn,
  }));
}

/** Overall record of one hero over all non-mirror recorded games (tie = half a win). */
export function heroRecord(id: string): { games: number; winRate: number } | null {
  const t = W.heroes[id];
  if (!t || t[0] === 0) return null;
  return { games: t[0], winRate: (t[1] + t[2] / 2) / t[0] };
}
