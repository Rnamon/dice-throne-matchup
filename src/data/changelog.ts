export interface ChangelogEntry {
  version: string;
  date: string;
  notes: string[];
}

/** Newest first. Every upload to GitHub gets a new entry and a version bump (package.json "0.0.N" shows as "0.0N"). */
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.02',
    date: '2026-12-14',
    notes: [
      'Real win rates: imported 50,870 recorded games from Dice Throne Academy (Jan-Nov 2026). All 990 matchups now carry observed data.',
      'Win rates are pulled toward the tier prior with 25 phantom games, so a pair with few games cannot look certain.',
      'Hero profile now shows overall win rate and recorded games.',
      'Settings: new About section with the version and this change log.',
      'New import script (scripts/import-matches.mjs) to refresh the data from a new CSV.',
    ],
  },
  {
    version: '0.01',
    date: '2026-12-14',
    notes: [
      'First release: 45 heroes, 5-step draft flow (team, opponent, ban, counter-ban, pick, battle guide).',
      'Ban and pick recommendations with short explanations, three strategy modes, optional game theory.',
      'Matchup matrix, hero encyclopedia, history and statistics, tournament mode, printable sheet, backups.',
      'Works offline as an installable app, using the DT Matrix look.',
      'Matchup scores came from the published tier list only (low confidence).',
    ],
  },
];

export const APP_VERSION = CHANGELOG[0].version;
