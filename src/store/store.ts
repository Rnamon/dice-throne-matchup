import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import { HERO_BY_ID } from '../data/heroes';
import builtin from '../data/matchups.json';
import { observedEntries } from '../data/winrates';
import type { EngineContext, HeroId, MatchupDatabase, MatchupEntry, Mode, Roster } from '../engine/types';
import { buildDb, pairKey } from '../engine/scoring';
import { validateBackup, validateMatchupDb } from '../engine/validate';
import { idbClear, idbDelete, idbGet, idbKeys, idbSet } from './db';
import {
  DATA_KEYS, DEFAULT_DATA, DEFAULT_PREFS, EMPTY_DRAFT, STEPS,
  type DraftState, type MatchRecord, type PersistedData, type Prefs, type Result, type Step, type Tournament,
} from './model';

const PREFS_KEY = 'dtm-prefs-v1';
const HANDWRITTEN = builtin as unknown as MatchupDatabase;
/** Built-in database = observed win rates for every recorded pair, with hand-written entries layered on top (notes, guides). */
export const BUILTIN_DB: MatchupDatabase = (() => {
  const m = new Map<string, MatchupEntry>();
  for (const e of observedEntries()) m.set(pairKey(e.heroA, e.heroB), e);
  for (const h of HANDWRITTEN.matchups) {
    const k = pairKey(h.heroA, h.heroB);
    const o = m.get(k);
    // keep the observed numbers, take the written content from the hand-written entry
    m.set(k, o ? { ...h, observedWinRate: o.observedWinRate, sampleSize: o.sampleSize, dataType: o.dataType, confidence: o.confidence, sources: [...o.sources, ...h.sources] } : h);
  }
  return { ...HANDWRITTEN, matchups: [...m.values()] };
})();

const uid = (): string => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

function loadPrefs(): Prefs {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PREFS_KEY) : null;
    if (raw) return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return { ...DEFAULT_PREFS };
}

export interface AppState extends PersistedData {
  ready: boolean;
  prefs: Prefs;
  /** object URLs for hero artwork the user imported (key = hero id) */
  artUrls: Record<HeroId, string>;
  toast: string | null;

  // lifecycle
  hydrate: () => Promise<void>;
  flush: () => Promise<void>;
  notify: (msg: string) => void;

  // prefs
  setPrefs: (p: Partial<Prefs>) => void;
  setMode: (m: Mode) => void;

  // rosters / familiarity
  activeRoster: () => Roster;
  createRoster: (name: string, heroIds: HeroId[]) => string;
  renameRoster: (id: string, name: string) => void;
  setRosterHeroes: (id: string, heroIds: HeroId[]) => void;
  deleteRoster: (id: string) => void;
  setActiveRoster: (id: string) => void;
  setFamiliarity: (hero: HeroId, value: number) => void;
  setRole: (hero: HeroId, role: string) => void;

  // draft
  startDraft: () => void;
  toggleOpp: (hero: HeroId) => boolean;
  undoOpp: () => void;
  clearOpp: () => void;
  analyze: () => void;
  confirmBan: (hero: HeroId, recommended: HeroId) => void;
  setOppBan: (hero: HeroId, recommendedPick: HeroId | null) => void;
  confirmPick: (hero: HeroId, recommended?: HeroId | null) => void;
  clearPick: () => void;
  setOppPick: (hero: HeroId) => void;
  goStep: (step: Step) => void;
  resetDraft: () => void;

  // matchup data
  setOverride: (a: HeroId, b: HeroId, scoreOfA: number | null) => void;
  setMatchupNote: (key: string, note: string) => void;
  setHeroNote: (hero: HeroId, note: string) => void;
  importMatchupDb: (json: unknown) => { ok: boolean; errors: string[]; count: number };
  restoreOriginalDb: () => void;
  resetAllOverrides: () => void;

  // history
  addMatch: (m: Omit<MatchRecord, 'id' | 'createdAt'>) => MatchRecord;
  updateMatch: (id: string, patch: Partial<MatchRecord>) => void;
  deleteMatch: (id: string) => void;
  createTournament: (name: string, heroIds: HeroId[]) => string;
  endTournament: (id: string) => void;
  setActiveTournament: (id: string | null) => void;
  deleteTournament: (id: string) => void;

  // art
  setArt: (hero: HeroId, file: Blob) => Promise<void>;
  clearArt: (hero: HeroId) => Promise<void>;

  // backup
  exportBackup: () => Promise<string>;
  importBackup: (json: unknown) => Promise<{ ok: boolean; errors: string[] }>;
  eraseEverything: () => Promise<void>;
}

const artKey = (h: string) => `art:${h}`;

/** Normalise anything loaded from storage so a corrupt or old record can never crash the app. */
function sanitize(d: Partial<PersistedData>): PersistedData {
  const base = DEFAULT_DATA();
  const out: PersistedData = { ...base, ...d } as PersistedData;
  out.rosters = (Array.isArray(d.rosters) ? d.rosters : base.rosters).filter(
    (r) => r && Array.isArray(r.heroIds) && r.heroIds.length === 3 && r.heroIds.every((h) => HERO_BY_ID[h]),
  );
  if (!out.rosters.length) out.rosters = base.rosters;
  if (!out.rosters.some((r) => r.id === out.activeRosterId)) out.activeRosterId = out.rosters[0].id;
  out.familiarity = { ...base.familiarity, ...(d.familiarity ?? {}) };
  out.roles = { ...base.roles, ...(d.roles ?? {}) };
  out.matches = Array.isArray(d.matches) ? d.matches : [];
  out.tournaments = Array.isArray(d.tournaments) ? d.tournaments : [];
  out.overrides = d.overrides && typeof d.overrides === 'object' ? d.overrides : {};
  const dr = d.draft;
  out.draft = dr && STEPS.includes(dr.step) && Array.isArray(dr.mine) && dr.mine.length === 3 ? { ...EMPTY_DRAFT(), ...dr } : EMPTY_DRAFT(out.activeRosterId, out.rosters.find((r) => r.id === out.activeRosterId)!.heroIds);
  return out;
}

export function createAppStore() {
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const dirty = new Set<keyof PersistedData>();

  const store = createStore<AppState>()((set, get) => {
    const persist = (...keys: Array<keyof PersistedData>) => {
      keys.forEach((k) => dirty.add(k));
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { void get().flush(); }, 150);
    };
    const patchDraft = (p: Partial<DraftState>) => {
      set((s) => ({ draft: { ...s.draft, ...p } }));
      persist('draft');
    };

    return {
      ...DEFAULT_DATA(),
      ready: false,
      prefs: loadPrefs(),
      artUrls: {},
      toast: null,

      async hydrate() {
        const loaded: Partial<PersistedData> = {};
        try {
          for (const k of DATA_KEYS) {
            const v = await idbGet(k);
            if (v !== undefined) (loaded as Record<string, unknown>)[k] = v;
          }
          const keys = await idbKeys();
          const artUrls: Record<string, string> = {};
          for (const k of keys.filter((x) => x.startsWith('art:'))) {
            const blob = await idbGet<Blob>(k);
            if (blob && typeof URL !== 'undefined' && 'createObjectURL' in URL) artUrls[k.slice(4)] = URL.createObjectURL(blob);
          }
          set({ ...sanitize(loaded), artUrls, prefs: loadPrefs(), ready: true });
        } catch (e) {
          console.error('hydrate failed, starting with defaults', e);
          set({ ...DEFAULT_DATA(), ready: true });
        }
      },

      async flush() {
        if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
        const keys = [...dirty];
        dirty.clear();
        const s = get();
        for (const k of keys) {
          try { await idbSet(k, s[k]); } catch (e) { console.error('save failed', k, e); }
        }
      },

      notify(msg) {
        set({ toast: msg });
        setTimeout(() => { if (get().toast === msg) set({ toast: null }); }, 2200);
      },

      setPrefs(p) {
        const prefs = { ...get().prefs, ...p };
        set({ prefs });
        try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* private mode */ }
      },
      setMode(m) { get().setPrefs({ mode: m }); },

      activeRoster() {
        const s = get();
        const t = s.activeTournamentId ? s.tournaments.find((x) => x.id === s.activeTournamentId && !x.ended) : undefined;
        if (t) return { id: `tournament:${t.id}`, name: `${t.name} (locked)`, heroIds: t.heroIds };
        return s.rosters.find((r) => r.id === s.activeRosterId) ?? s.rosters[0];
      },
      createRoster(name, heroIds) {
        const r: Roster = { id: uid(), name: name.trim() || 'New roster', heroIds };
        set((s) => ({ rosters: [...s.rosters, r], activeRosterId: r.id }));
        persist('rosters', 'activeRosterId');
        return r.id;
      },
      renameRoster(id, name) {
        set((s) => ({ rosters: s.rosters.map((r) => (r.id === id ? { ...r, name: name.trim() || r.name } : r)) }));
        persist('rosters');
      },
      setRosterHeroes(id, heroIds) {
        if (heroIds.length !== 3 || new Set(heroIds).size !== 3) return;
        set((s) => ({ rosters: s.rosters.map((r) => (r.id === id ? { ...r, heroIds } : r)) }));
        persist('rosters');
        const d = get().draft;
        if (d.step === 'team' && d.rosterId === id) patchDraft({ mine: heroIds });
      },
      deleteRoster(id) {
        const s = get();
        if (s.rosters.length <= 1) return;
        const rosters = s.rosters.filter((r) => r.id !== id);
        set({ rosters, activeRosterId: s.activeRosterId === id ? rosters[0].id : s.activeRosterId });
        persist('rosters', 'activeRosterId');
      },
      setActiveRoster(id) {
        const r = get().rosters.find((x) => x.id === id);
        if (!r) return;
        set({ activeRosterId: id });
        persist('activeRosterId');
        if (get().draft.step === 'team') patchDraft({ rosterId: id, mine: r.heroIds });
      },
      setFamiliarity(hero, value) {
        set((s) => ({ familiarity: { ...s.familiarity, [hero]: Math.min(5, Math.max(1, Math.round(value))) } }));
        persist('familiarity');
      },
      setRole(hero, role) {
        set((s) => ({ roles: { ...s.roles, [hero]: role } }));
        persist('roles');
      },

      startDraft() {
        const r = get().activeRoster();
        set({ draft: { ...EMPTY_DRAFT(r.id, r.heroIds), step: 'opp', startedAt: new Date().toISOString() } });
        persist('draft');
      },
      toggleOpp(hero) {
        const d = get().draft;
        if (d.opp.includes(hero)) { patchDraft({ opp: d.opp.filter((h) => h !== hero) }); return true; }
        if (d.opp.length >= 3) return false;
        patchDraft({ opp: [...d.opp, hero] });
        return true;
      },
      undoOpp() { patchDraft({ opp: get().draft.opp.slice(0, -1) }); },
      clearOpp() { patchDraft({ opp: [] }); },
      analyze() {
        const d = get().draft;
        if (d.opp.length !== 3) return;
        const now = new Date().toISOString();
        const usage = { ...get().usage };
        for (const h of d.opp) usage[h] = { count: (usage[h]?.count ?? 0) + 1, last: now };
        set({ usage });
        persist('usage');
        patchDraft({ step: 'ban', myBan: null, oppBan: null, myPick: null, oppPick: null });
      },
      confirmBan(hero, recommended) {
        patchDraft({ step: 'oppban', myBan: hero, recommendedBan: recommended, oppBan: null, myPick: null, oppPick: null });
      },
      setOppBan(hero, recommendedPick) {
        patchDraft({ step: 'pick', oppBan: hero, recommendedPick, myPick: null, oppPick: null });
      },
      confirmPick(hero, recommended) { patchDraft({ myPick: hero, recommendedPick: recommended ?? get().draft.recommendedPick }); },
      clearPick() { patchDraft({ myPick: null }); },
      setOppPick(hero) { patchDraft({ oppPick: hero, step: 'battle' }); },
      goStep(step) {
        const d = get().draft;
        const idx = STEPS.indexOf(step);
        const clear: Partial<DraftState> = { step };
        if (idx <= STEPS.indexOf('opp')) { Object.assign(clear, { myBan: null, oppBan: null, myPick: null, oppPick: null, recommendedBan: null, recommendedPick: null }); }
        else if (idx <= STEPS.indexOf('ban')) Object.assign(clear, { myBan: null, oppBan: null, myPick: null, oppPick: null, recommendedBan: null, recommendedPick: null });
        else if (idx <= STEPS.indexOf('oppban')) Object.assign(clear, { oppBan: null, myPick: null, oppPick: null, recommendedPick: null });
        else if (idx <= STEPS.indexOf('pick')) Object.assign(clear, { myPick: null, oppPick: null });
        if (idx < STEPS.indexOf(d.step)) patchDraft(clear);
      },
      resetDraft() {
        const r = get().activeRoster();
        set({ draft: EMPTY_DRAFT(r.id, r.heroIds) });
        persist('draft');
      },

      setOverride(a, b, scoreOfA) {
        const key = pairKey(a, b);
        const o = { ...get().overrides };
        if (scoreOfA === null) delete o[key];
        else o[key] = Math.min(100, Math.max(0, a <= b ? scoreOfA : 100 - scoreOfA));
        set({ overrides: o });
        persist('overrides');
      },
      setMatchupNote(key, note) {
        const n = { ...get().matchupNotes };
        if (note.trim()) n[key] = note; else delete n[key];
        set({ matchupNotes: n });
        persist('matchupNotes');
      },
      setHeroNote(hero, note) {
        const n = { ...get().heroNotes };
        if (note.trim()) n[hero] = note; else delete n[hero];
        set({ heroNotes: n });
        persist('heroNotes');
      },
      importMatchupDb(json) {
        const v = validateMatchupDb(json);
        if (!v.ok || !v.value) return { ok: false, errors: v.errors, count: 0 };
        set({ importedDb: v.value });
        persist('importedDb');
        return { ok: true, errors: [], count: v.value.matchups.length };
      },
      restoreOriginalDb() { set({ importedDb: null }); persist('importedDb'); },
      resetAllOverrides() { set({ overrides: {} }); persist('overrides'); },

      addMatch(m) {
        const rec: MatchRecord = { ...m, id: uid(), createdAt: new Date().toISOString() };
        set((s) => ({ matches: [rec, ...s.matches] }));
        persist('matches');
        return rec;
      },
      updateMatch(id, patch) {
        set((s) => ({ matches: s.matches.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
        persist('matches');
      },
      deleteMatch(id) {
        set((s) => ({ matches: s.matches.filter((m) => m.id !== id) }));
        persist('matches');
      },
      createTournament(name, heroIds) {
        const t: Tournament = { id: uid(), name: name.trim() || 'Tournament', createdAt: new Date().toISOString(), heroIds, ended: false };
        set((s) => ({ tournaments: [t, ...s.tournaments], activeTournamentId: t.id }));
        persist('tournaments', 'activeTournamentId');
        return t.id;
      },
      endTournament(id) {
        set((s) => ({ tournaments: s.tournaments.map((t) => (t.id === id ? { ...t, ended: true } : t)), activeTournamentId: s.activeTournamentId === id ? null : s.activeTournamentId }));
        persist('tournaments', 'activeTournamentId');
      },
      setActiveTournament(id) { set({ activeTournamentId: id }); persist('activeTournamentId'); },
      deleteTournament(id) {
        set((s) => ({ tournaments: s.tournaments.filter((t) => t.id !== id), activeTournamentId: s.activeTournamentId === id ? null : s.activeTournamentId }));
        persist('tournaments', 'activeTournamentId');
      },

      async setArt(hero, file) {
        await idbSet(artKey(hero), file);
        const prev = get().artUrls[hero];
        if (prev) URL.revokeObjectURL(prev);
        set((s) => ({ artUrls: { ...s.artUrls, [hero]: URL.createObjectURL(file) } }));
      },
      async clearArt(hero) {
        await idbDelete(artKey(hero));
        const prev = get().artUrls[hero];
        if (prev) URL.revokeObjectURL(prev);
        set((s) => { const a = { ...s.artUrls }; delete a[hero]; return { artUrls: a }; });
      },

      async exportBackup() {
        await get().flush();
        const s = get();
        const data: Record<string, unknown> = {};
        for (const k of DATA_KEYS) data[k] = s[k];
        const art: Record<string, string> = {};
        for (const h of Object.keys(s.artUrls)) {
          const blob = await idbGet<Blob>(artKey(h));
          if (blob) art[h] = await new Promise<string>((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.readAsDataURL(blob); });
        }
        return JSON.stringify({ app: 'dice-throne-matchup', backupVersion: 1, exportedAt: new Date().toISOString(), prefs: s.prefs, data, art }, null, 2);
      },
      async importBackup(json) {
        const v = validateBackup(json);
        if (!v.ok || !v.value) return { ok: false, errors: v.errors };
        const b = v.value as { data: Partial<PersistedData>; prefs?: Partial<Prefs>; art?: Record<string, string> };
        const clean = sanitize(b.data);
        for (const k of DATA_KEYS) await idbSet(k, clean[k]);
        if (b.art) for (const [h, url] of Object.entries(b.art)) {
          if (!HERO_BY_ID[h] || typeof url !== 'string' || !url.startsWith('data:image/')) continue;
          const blob = await (await fetch(url)).blob();
          await idbSet(artKey(h), blob);
        }
        if (b.prefs) get().setPrefs(b.prefs);
        await get().hydrate();
        return { ok: true, errors: [] };
      },
      async eraseEverything() {
        await idbClear();
        try { localStorage.removeItem(PREFS_KEY); } catch { /* ignore */ }
        set({ ...DEFAULT_DATA(), prefs: { ...DEFAULT_PREFS }, artUrls: {} });
      },
    };
  });
  return store;
}

export const appStore = createAppStore();
export const useApp = <T,>(selector: (s: AppState) => T): T => useStore(appStore, selector);

/** The merged matchup database: built-in entries, then any imported ones (imported wins for the same pair). */
export function effectiveEntries(importedDb: MatchupDatabase | null): MatchupEntry[] {
  const m = buildDb(BUILTIN_DB.matchups);
  if (importedDb) for (const e of importedDb.matchups) m.set(pairKey(e.heroA, e.heroB), e);
  return [...m.values()];
}

export function makeContext(s: Pick<AppState, 'importedDb' | 'overrides' | 'familiarity' | 'prefs'>): EngineContext {
  return {
    db: buildDb(effectiveEntries(s.importedDb)),
    overrides: s.overrides,
    familiarity: s.familiarity,
    settings: { mode: s.prefs.mode, mirrorsAllowed: s.prefs.mirrorsAllowed, useTierPrior: s.prefs.useTierPrior },
    heroTier: (id) => HERO_BY_ID[id]?.tier,
  };
}

export function resultOf(r: Result): number { return r === 'win' ? 1 : r === 'draw' ? 0.5 : 0; }
