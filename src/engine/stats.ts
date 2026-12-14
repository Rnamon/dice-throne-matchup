import type { HeroId } from './types';
import type { MatchRecord } from '../store/model';

/** Win rate counts a draw as half a win. */
export const score = (m: Pick<MatchRecord, 'result'>): number => (m.result === 'win' ? 1 : m.result === 'draw' ? 0.5 : 0);

export interface Tally { games: number; wins: number; losses: number; draws: number; rate: number }
const tally = (ms: MatchRecord[]): Tally => {
  const wins = ms.filter((m) => m.result === 'win').length;
  const losses = ms.filter((m) => m.result === 'loss').length;
  const draws = ms.filter((m) => m.result === 'draw').length;
  const games = ms.length;
  return { games, wins, losses, draws, rate: games ? (wins + 0.5 * draws) / games : 0 };
};

function groupBy<K extends string>(ms: MatchRecord[], keys: (m: MatchRecord) => K[]): Record<K, MatchRecord[]> {
  const out = {} as Record<K, MatchRecord[]>;
  for (const m of ms) for (const k of new Set(keys(m))) (out[k] ??= []).push(m);
  return out;
}
const top = <K extends string>(counts: Record<K, number>, n = 3): Array<[K, number]> =>
  (Object.entries(counts) as Array<[K, number]>).sort((a, b) => b[1] - a[1]).slice(0, n);
const countBy = <K extends string>(items: (K | null)[]): Record<K, number> => {
  const c = {} as Record<K, number>;
  for (const k of items) if (k) c[k] = (c[k] ?? 0) + 1;
  return c;
};

export interface PersonalStats {
  total: Tally;
  perHero: Array<[HeroId, Tally]>;
  vsOpponent: Array<[HeroId, Tally]>;
  mostBannedByMe: Array<[HeroId, number]>;
  mostBannedAgainstMe: Array<[HeroId, number]>;
  mostSelected: Array<[HeroId, number]>;
  mostEncountered: Array<[HeroId, number]>;
  bestRoster: { heroIds: HeroId[]; tally: Tally } | null;
  followed: Tally;
  ignored: Tally;
  hardest: Array<[HeroId, Tally]>;
}

export function personalStats(matches: MatchRecord[], minGames = 2): PersonalStats {
  const picks = groupBy(matches.filter((m) => m.myPick), (m) => [m.myPick as HeroId]);
  const vs = groupBy(matches.filter((m) => m.oppPick), (m) => [m.oppPick as HeroId]);
  const byRoster = groupBy(matches, (m) => [[...m.myRoster].sort().join('|')]);
  const rosterRows = Object.entries(byRoster).map(([k, ms]) => ({ heroIds: k.split('|'), tally: tally(ms) })).filter((r) => r.tally.games >= minGames)
    .sort((a, b) => b.tally.rate - a.tally.rate || b.tally.games - a.tally.games);
  const vsRows = Object.entries(vs).map(([h, ms]) => [h, tally(ms)] as [HeroId, Tally]);
  return {
    total: tally(matches),
    perHero: Object.entries(picks).map(([h, ms]) => [h, tally(ms)] as [HeroId, Tally]).sort((a, b) => b[1].games - a[1].games),
    vsOpponent: vsRows.sort((a, b) => b[1].games - a[1].games),
    mostBannedByMe: top(countBy(matches.map((m) => m.myBan))),
    mostBannedAgainstMe: top(countBy(matches.map((m) => m.oppBan))),
    mostSelected: top(countBy(matches.map((m) => m.myPick))),
    mostEncountered: top(countBy(matches.flatMap((m) => m.oppRoster))),
    bestRoster: rosterRows[0] ?? null,
    followed: tally(matches.filter((m) => m.followedRecommendation)),
    ignored: tally(matches.filter((m) => !m.followedRecommendation)),
    hardest: vsRows.filter(([, t]) => t.games >= minGames).sort((a, b) => a[1].rate - b[1].rate || b[1].games - a[1].games).slice(0, 5),
  };
}

const csvCell = (v: unknown): string => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const CSV_HEADER = ['date', 'tournament', 'round', 'opponent', 'my_roster', 'opp_roster', 'my_ban', 'opp_ban', 'my_pick', 'opp_pick', 'recommended_ban', 'recommended_pick', 'followed_recommendation', 'result', 'my_health', 'opp_health', 'notes'];

export function matchesToCsv(matches: MatchRecord[]): string {
  const rows = matches.map((m) => [m.date, m.tournamentName, m.round, m.opponentName, m.myRoster.join('/'), m.oppRoster.join('/'), m.myBan, m.oppBan, m.myPick, m.oppPick,
    m.recommendedBan, m.recommendedPick, m.followedRecommendation ? 'yes' : 'no', m.result, m.myHealth, m.oppHealth, m.notes]);
  return [CSV_HEADER, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}
