import type { HeroId, MatchupDatabase, Mode, Roster } from '../engine/types';

export type Step = 'team' | 'opp' | 'ban' | 'oppban' | 'pick' | 'battle';
export const STEPS: Step[] = ['team', 'opp', 'ban', 'oppban', 'pick', 'battle'];

export interface DraftState {
  step: Step;
  rosterId: string;
  mine: HeroId[];
  opp: HeroId[];
  myBan: HeroId | null; // the opposing hero I banned
  oppBan: HeroId | null; // my hero the opponent banned
  myPick: HeroId | null;
  oppPick: HeroId | null;
  recommendedBan: HeroId | null;
  recommendedPick: HeroId | null;
  startedAt: string | null;
}

export type Result = 'win' | 'loss' | 'draw';

export interface MatchRecord {
  id: string;
  createdAt: string;
  tournamentId: string | null;
  tournamentName: string;
  date: string;
  round: number | null;
  opponentName: string;
  myRoster: HeroId[];
  oppRoster: HeroId[];
  myBan: HeroId | null;
  oppBan: HeroId | null;
  myPick: HeroId | null;
  oppPick: HeroId | null;
  recommendedBan: HeroId | null;
  recommendedPick: HeroId | null;
  followedRecommendation: boolean;
  result: Result;
  myHealth: number | null;
  oppHealth: number | null;
  notes: string;
}

export interface Tournament {
  id: string;
  name: string;
  createdAt: string;
  /** roster locked for the event */
  heroIds: HeroId[];
  ended: boolean;
}

export interface Prefs {
  mode: Mode;
  mirrorsAllowed: boolean;
  useTierPrior: boolean;
  advancedGameTheory: boolean;
  skipTeamScreen: boolean;
  /** electronic aids not allowed during rounds: the live draft assistant is switched off */
  prepMode: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  mode: 'balanced',
  mirrorsAllowed: true,
  useTierPrior: true,
  advancedGameTheory: false,
  skipTeamScreen: false,
  prepMode: false,
};

export const DEFAULT_ROSTER: Roster = {
  id: 'default',
  name: 'Tournament roster',
  heroIds: ['pyromancer', 'forgemaster', 'black-widow'],
};

/** The user's own description of his default heroes. */
export const DEFAULT_ROLES: Record<HeroId, string> = {
  pyromancer: 'Main hero. Aggressive damage dealer.',
  forgemaster: 'Potential ban magnet. Armor-based defensive specialist.',
  'black-widow': 'Flexible scaling hero. Upgrade-based engine.',
};
/** High familiarity = 5, medium = 3 (the neutral value). Editable in the app. */
export const DEFAULT_FAMILIARITY: Record<HeroId, number> = { pyromancer: 5, forgemaster: 3, 'black-widow': 3 };

export const EMPTY_DRAFT = (rosterId = 'default', mine: HeroId[] = DEFAULT_ROSTER.heroIds): DraftState => ({
  step: 'team', rosterId, mine, opp: [], myBan: null, oppBan: null, myPick: null, oppPick: null,
  recommendedBan: null, recommendedPick: null, startedAt: null,
});

export interface PersistedData {
  rosters: Roster[];
  activeRosterId: string;
  familiarity: Record<HeroId, number>;
  roles: Record<HeroId, string>;
  draft: DraftState;
  overrides: Record<string, number>;
  matchupNotes: Record<string, string>;
  heroNotes: Record<HeroId, string>;
  matches: MatchRecord[];
  tournaments: Tournament[];
  activeTournamentId: string | null;
  usage: Record<HeroId, { count: number; last: string }>;
  importedDb: MatchupDatabase | null;
}

export const DEFAULT_DATA = (): PersistedData => ({
  rosters: [DEFAULT_ROSTER],
  activeRosterId: DEFAULT_ROSTER.id,
  familiarity: { ...DEFAULT_FAMILIARITY },
  roles: { ...DEFAULT_ROLES },
  draft: EMPTY_DRAFT(),
  overrides: {},
  matchupNotes: {},
  heroNotes: {},
  matches: [],
  tournaments: [],
  activeTournamentId: null,
  usage: {},
  importedDb: null,
});

export const DATA_KEYS = Object.keys(DEFAULT_DATA()) as Array<keyof PersistedData>;
