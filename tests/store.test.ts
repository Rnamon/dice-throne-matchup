import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createAppStore } from '../src/store/store';
import { idbClear } from '../src/store/db';
import { validateBackup, validateMatchupDb, emptyEntry } from '../src/engine/validate';
import { pairKey } from '../src/engine/scoring';

beforeEach(async () => { await idbClear(); });

const reload = async () => { const s = createAppStore(); await s.getState().hydrate(); return s; };
const sampleMatch = (over = {}) => ({
  tournamentId: null, tournamentName: 'Test Cup', date: '2026-12-14', round: 1, opponentName: 'Dana',
  myRoster: ['pyromancer', 'forgemaster', 'black-widow'], oppRoster: ['thor', 'ninja', 'druid'],
  myBan: 'thor', oppBan: 'forgemaster', myPick: 'pyromancer', oppPick: 'ninja', recommendedBan: 'thor', recommendedPick: 'pyromancer',
  followedRecommendation: true, result: 'win' as const, myHealth: 12, oppHealth: 0, notes: 'close one', ...over,
});

describe('first launch defaults', () => {
  it('preselects Pyromancer, Forgemaster and Black Widow', async () => {
    const s = await reload();
    expect(s.getState().activeRoster().heroIds).toEqual(['pyromancer', 'forgemaster', 'black-widow']);
    expect(s.getState().ready).toBe(true);
  });
});

describe('persistence across reloads', () => {
  it('personal overrides persist', async () => {
    const a = await reload();
    a.getState().setOverride('pyromancer', 'thor', 64);
    await a.getState().flush();
    const b = await reload();
    expect(b.getState().overrides[pairKey('pyromancer', 'thor')]).toBe(64);
  });
  it('overrides are stored from the view of the alphabetically-first hero', async () => {
    const a = await reload();
    a.getState().setOverride('thor', 'pyromancer', 30); // thor vs pyromancer = 30  ->  pyromancer vs thor = 70
    expect(a.getState().overrides['pyromancer|thor']).toBe(70);
    a.getState().setOverride('thor', 'pyromancer', null);
    expect(a.getState().overrides['pyromancer|thor']).toBeUndefined();
  });
  it('match history survives an application restart', async () => {
    const a = await reload();
    a.getState().addMatch(sampleMatch());
    a.getState().addMatch(sampleMatch({ result: 'loss', round: 2 }));
    await a.getState().flush();
    const b = await reload();
    expect(b.getState().matches).toHaveLength(2);
    expect(b.getState().matches.map((m) => m.result).sort()).toEqual(['loss', 'win']);
  });
  it('the current draft is preserved after a reload', async () => {
    const a = await reload();
    a.getState().startDraft();
    a.getState().toggleOpp('thor'); a.getState().toggleOpp('ninja'); a.getState().toggleOpp('druid');
    a.getState().analyze();
    a.getState().confirmBan('thor', 'thor');
    await a.getState().flush();
    const b = await reload();
    const d = b.getState().draft;
    expect(d.step).toBe('oppban');
    expect(d.opp).toEqual(['thor', 'ninja', 'druid']);
    expect(d.myBan).toBe('thor');
  });
  it('rosters, familiarity and notes persist', async () => {
    const a = await reload();
    const id = a.getState().createRoster('Backup', ['thor', 'ninja', 'druid']);
    a.getState().setFamiliarity('thor', 4);
    a.getState().setHeroNote('thor', 'hits hard');
    await a.getState().flush();
    const b = await reload();
    expect(b.getState().rosters.find((r) => r.id === id)?.heroIds).toEqual(['thor', 'ninja', 'druid']);
    expect(b.getState().familiarity.thor).toBe(4);
    expect(b.getState().heroNotes.thor).toBe('hits hard');
  });
  it('survives corrupt stored data without crashing', async () => {
    const { idbSet } = await import('../src/store/db');
    await idbSet('rosters', [{ id: 'x', name: 'bad', heroIds: ['nope', 'nope', 'nope'] }]);
    await idbSet('draft', { step: 'weird' });
    await idbSet('matches', 'not-an-array');
    const s = await reload();
    expect(s.getState().rosters.length).toBeGreaterThan(0);
    expect(Array.isArray(s.getState().matches)).toBe(true);
    expect(s.getState().draft.step).toBe('team');
  });
});

describe('roster rules', () => {
  it('requires exactly three distinct heroes', async () => {
    const s = await reload();
    const id = s.getState().activeRosterId;
    s.getState().setRosterHeroes(id, ['thor', 'thor', 'ninja']);
    s.getState().setRosterHeroes(id, ['thor', 'ninja']);
    expect(s.getState().activeRoster().heroIds).toEqual(['pyromancer', 'forgemaster', 'black-widow']);
    s.getState().setRosterHeroes(id, ['thor', 'ninja', 'druid']);
    expect(s.getState().activeRoster().heroIds).toEqual(['thor', 'ninja', 'druid']);
  });
  it('the opponent selection holds exactly three heroes', async () => {
    const s = await reload();
    s.getState().startDraft();
    expect(s.getState().toggleOpp('thor')).toBe(true);
    s.getState().toggleOpp('ninja'); s.getState().toggleOpp('druid');
    expect(s.getState().toggleOpp('loki')).toBe(false);
    expect(s.getState().draft.opp).toHaveLength(3);
    s.getState().undoOpp();
    expect(s.getState().draft.opp).toEqual(['thor', 'ninja']);
  });
  it('going back in the draft clears the later steps', async () => {
    const s = await reload();
    s.getState().startDraft();
    ['thor', 'ninja', 'druid'].forEach((h) => s.getState().toggleOpp(h));
    s.getState().analyze();
    s.getState().confirmBan('thor', 'thor');
    s.getState().setOppBan('forgemaster', 'pyromancer');
    s.getState().goStep('ban');
    const d = s.getState().draft;
    expect(d.step).toBe('ban');
    expect(d.myBan).toBeNull(); expect(d.oppBan).toBeNull();
    expect(d.opp).toHaveLength(3);
  });
});

describe('imports are validated', () => {
  it('accepts a well-formed matchup database', () => {
    const e = emptyEntry('pyromancer', 'thor'); e.baseScore = 58; e.dataType = 'expert'; e.confidence = 'moderate';
    expect(validateMatchupDb({ schemaVersion: 1, databaseVersion: 'x', lastResearchUpdate: null, matchups: [e] }).ok).toBe(true);
  });
  it('rejects unknown heroes, bad scores, duplicates and missing sample sizes', () => {
    const bad = emptyEntry('pyromancer', 'shield-maiden');
    expect(validateMatchupDb({ schemaVersion: 1, databaseVersion: 'x', matchups: [bad] }).ok).toBe(false);
    const e = emptyEntry('pyromancer', 'thor'); e.baseScore = 140;
    expect(validateMatchupDb({ schemaVersion: 1, databaseVersion: 'x', matchups: [e] }).ok).toBe(false);
    const d1 = emptyEntry('pyromancer', 'thor'), d2 = emptyEntry('thor', 'pyromancer');
    expect(validateMatchupDb({ schemaVersion: 1, databaseVersion: 'x', matchups: [d1, d2] }).ok).toBe(false);
    const o = emptyEntry('pyromancer', 'thor'); o.observedWinRate = 0.6;
    expect(validateMatchupDb({ schemaVersion: 1, databaseVersion: 'x', matchups: [o] }).ok).toBe(false);
    expect(validateMatchupDb('nope').ok).toBe(false);
    expect(validateMatchupDb({ matchups: 5 }).ok).toBe(false);
  });
  it('a rejected import changes nothing', async () => {
    const s = await reload();
    const r = s.getState().importMatchupDb({ schemaVersion: 1, databaseVersion: 'x', matchups: [{ heroA: 'zzz' }] });
    expect(r.ok).toBe(false);
    expect(s.getState().importedDb).toBeNull();
  });
  it('an accepted import is kept separate from personal overrides and can be reverted', async () => {
    const s = await reload();
    s.getState().setOverride('pyromancer', 'thor', 40);
    const e = emptyEntry('pyromancer', 'thor'); e.baseScore = 60;
    expect(s.getState().importMatchupDb({ schemaVersion: 1, databaseVersion: 'imp', matchups: [e] }).ok).toBe(true);
    expect(s.getState().overrides[pairKey('pyromancer', 'thor')]).toBe(40); // untouched
    s.getState().restoreOriginalDb();
    expect(s.getState().importedDb).toBeNull();
    expect(s.getState().overrides[pairKey('pyromancer', 'thor')]).toBe(40);
  });
  it('validates backups and round-trips one', async () => {
    expect(validateBackup({}).ok).toBe(false);
    expect(validateBackup({ app: 'dice-throne-matchup', backupVersion: 1, data: { familiarity: { thor: 9 } } }).ok).toBe(false);
    const a = await reload();
    a.getState().addMatch(sampleMatch());
    a.getState().setOverride('pyromancer', 'thor', 61);
    const json = JSON.parse(await a.getState().exportBackup());
    await idbClear();
    const b = await reload();
    expect(b.getState().matches).toHaveLength(0);
    const r = await b.getState().importBackup(json);
    expect(r.ok).toBe(true);
    expect(b.getState().matches).toHaveLength(1);
    expect(b.getState().overrides[pairKey('pyromancer', 'thor')]).toBe(61);
  });
});

import { matchesToCsv, personalStats } from '../src/engine/stats';
import type { MatchRecord } from '../src/store/model';

const mk = (over: Partial<MatchRecord>): MatchRecord => ({
  id: Math.random().toString(), createdAt: '', tournamentId: null, tournamentName: '', date: '2026-12-14', round: null, opponentName: '',
  myRoster: ['pyromancer', 'forgemaster', 'black-widow'], oppRoster: ['thor', 'ninja', 'druid'], myBan: 'thor', oppBan: 'forgemaster',
  myPick: 'pyromancer', oppPick: 'ninja', recommendedBan: 'thor', recommendedPick: 'pyromancer', followedRecommendation: true,
  result: 'win', myHealth: null, oppHealth: null, notes: '', ...over,
});

describe('personal statistics', () => {
  const ms = [
    mk({ result: 'win' }), mk({ result: 'win' }), mk({ result: 'loss', myPick: 'black-widow', oppPick: 'thor', followedRecommendation: false }),
    mk({ result: 'draw', myPick: 'black-widow', oppPick: 'thor', followedRecommendation: false }),
  ];
  it('counts totals and win rate (a draw is half a win)', () => {
    const s = personalStats(ms);
    expect(s.total).toMatchObject({ games: 4, wins: 2, losses: 1, draws: 1 });
    expect(s.total.rate).toBeCloseTo(2.5 / 4, 9);
  });
  it('splits results by following vs ignoring the recommendation', () => {
    const s = personalStats(ms);
    expect(s.followed).toMatchObject({ games: 2, wins: 2 });
    expect(s.ignored).toMatchObject({ games: 2, wins: 0, losses: 1, draws: 1 });
  });
  it('finds hardest matchups with a minimum sample', () => {
    const s = personalStats(ms);
    expect(s.hardest[0][0]).toBe('thor');
    expect(personalStats(ms, 5).hardest).toHaveLength(0);
  });
  it('handles an empty history', () => {
    const s = personalStats([]);
    expect(s.total.games).toBe(0);
    expect(s.bestRoster).toBeNull();
  });
  it('exports CSV with escaped commas, quotes and newlines', () => {
    const csv = matchesToCsv([mk({ notes: 'said "gg", left\nlater' })]);
    expect(csv.split('\r\n')[0]).toContain('followed_recommendation');
    expect(csv).toContain('"said ""gg"", left\nlater"');
  });
  it('a tournament locks the roster used by the draft', async () => {
    const s = await reload();
    const id = s.getState().createTournament('Cup', ['thor', 'ninja', 'druid']);
    expect(s.getState().activeRoster().heroIds).toEqual(['thor', 'ninja', 'druid']);
    s.getState().startDraft();
    expect(s.getState().draft.mine).toEqual(['thor', 'ninja', 'druid']);
    s.getState().endTournament(id);
    expect(s.getState().activeRoster().heroIds).toEqual(['pyromancer', 'forgemaster', 'black-widow']);
  });
});
