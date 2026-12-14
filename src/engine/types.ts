export type HeroId = string;

export type Tier = 'meta' | 'reliable' | 'situational' | 'struggles';

export interface Hero {
  id: HeroId;
  name: string;
  expansion: string;
  /** 1-6, copied from the Matrix app's roster (official complexity rating) */
  complexity: number;
  color: string;
  /** Tier from the dtacademy.dev "Current Meta" article (undated). */
  tier: Tier;
}

export type DataType = 'verified' | 'limited' | 'expert' | 'unknown';
export type Confidence = 'high' | 'moderate' | 'low';
export type Mode = 'safe' | 'balanced' | 'aggressive';

/** Guide text for one side of a matchup. Every field is optional: absent means "not researched yet". */
export interface SideGuide {
  summary?: string;
  early?: string[];
  mid?: string[];
  end?: string[];
  watchOut?: string[];
  doNotForget?: string[];
  openingStrategy?: string[];
  cardPriorities?: string[];
  dicePriorities?: string[];
  statusEffects?: string[];
  mostDangerousAbility?: string;
  bestCase?: string;
  worstCase?: string;
}

export interface SourceRef {
  title: string;
  url?: string;
  accessed?: string;
  note?: string;
}

/** One unique matchup. Scores are from heroA's point of view; heroB's view is always 100 - score. */
export interface MatchupEntry {
  heroA: HeroId;
  heroB: HeroId;
  baseScore: number | null;
  observedWinRate: number | null; // 0..1, heroA's observed win rate
  sampleSize: number | null;
  dataType: DataType;
  confidence: Confidence;
  heroAAdvantages: string[];
  heroBAdvantages: string[];
  heroAStrategy: string[];
  heroBStrategy: string[];
  keyInteractions: string[];
  dangerousAbilities: string[];
  priorityStatusEffects: string[];
  recommendedCards: string[];
  commonMistakes: string[];
  guideA?: SideGuide;
  guideB?: SideGuide;
  sources: SourceRef[];
  lastUpdated: string | null;
  rulesVersion: string | null;
}

export interface MatchupDatabase {
  schemaVersion: number;
  databaseVersion: string;
  lastResearchUpdate: string | null;
  notes?: string;
  matchups: MatchupEntry[];
}

export type CellOrigin = 'override' | 'database' | 'observed' | 'tier' | 'mirror' | 'unknown';

/** Score of "me" versus "them", 0-100, 50 = even. */
export interface CellScore {
  me: HeroId;
  them: HeroId;
  score: number;
  dataType: DataType;
  confidence: Confidence;
  origin: CellOrigin;
  sampleSize: number | null;
  /** true when this pairing cannot occur (mirror matches switched off) */
  excluded?: boolean;
}

export interface Roster {
  id: string;
  name: string;
  heroIds: HeroId[]; // exactly 3
}

export interface EngineSettings {
  mode: Mode;
  mirrorsAllowed: boolean;
  useTierPrior: boolean;
}

/** Everything the engine needs to know about the world. Pure data, no storage access. */
export interface EngineContext {
  db: Map<string, MatchupEntry>;
  /** personal overrides, key = pairKey(a,b), value = score from the view of the alphabetically-first id */
  overrides: Record<string, number>;
  familiarity: Record<HeroId, number>;
  settings: EngineSettings;
  heroTier: (id: HeroId) => Tier | undefined;
}
