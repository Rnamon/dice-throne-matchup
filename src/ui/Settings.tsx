import { useRef, useState } from 'react';
import { HERO_BY_ID, HEROES, heroName } from '../data/heroes';
import { META_SOURCE } from '../data/meta';
import { APP_VERSION, CHANGELOG } from '../data/changelog';
import { WINRATE_META } from '../data/winrates';
import type { HeroId, Mode } from '../engine/types';
import { matchesToCsv } from '../engine/stats';
import { BUILTIN_DB, useApp } from '../store/store';
import { Face, Seg, download } from './common';
import { HeroPicker } from './HeroPicker';
import { MatchupSheet } from './MatchupSheet';

const MODES: Array<[Mode, string]> = [['safe', 'Safe'], ['balanced', 'Balanced'], ['aggressive', 'Aggressive']];

function Switch({ title, desc, checked, onChange }: { title: string; desc: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="switch">
      <span><span className="t">{title}</span><div className="d">{desc}</div></span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function readJson(file: File): Promise<unknown> {
  return file.text().then((t) => JSON.parse(t));
}

export function SettingsScreen() {
  const s = useApp((x) => x);
  const roster = useApp((x) => x.rosters.find((r) => r.id === x.activeRosterId) ?? x.rosters[0]);
  const [newName, setNewName] = useState('');
  const [picking, setPicking] = useState<{ slot: number; mode: 'edit' | 'new' } | null>(null);
  const [draftHeroes, setDraftHeroes] = useState<HeroId[]>([]);
  const [artHero, setArtHero] = useState<HeroId>('pyromancer');
  const [cell, setCell] = useState<{ me: HeroId; them: HeroId } | null>(null);
  const [msg, setMsg] = useState<string[]>([]);
  const dbFile = useRef<HTMLInputElement>(null);
  const bkFile = useRef<HTMLInputElement>(null);
  const artFile = useRef<HTMLInputElement>(null);
  const overrides = Object.entries(s.overrides);
  const importedDb = s.importedDb;
  const locked = s.activeTournamentId && s.tournaments.some((t) => t.id === s.activeTournamentId && !t.ended);

  const setSlot = (i: number, h: HeroId) => {
    if (picking?.mode === 'new') { const a = [...draftHeroes]; a[i] = h; setDraftHeroes(a); return; }
    const next = [...roster.heroIds]; next[i] = h; s.setRosterHeroes(roster.id, next);
  };

  return (
    <section className="screen on pad">
      <div className="card settings-sec">
        <div className="eyebrow">About</div>
        <div className="kvs mt">
          <div className="kv"><span>Version</span><b>{APP_VERSION}</b></div>
        </div>
        <div className="sub-h">What changed</div>
        {CHANGELOG.map((c) => (
          <div key={c.version} className="mt">
            <b>v{c.version}</b> <span className="hint">{c.date}</span>
            <ul className="bul">{c.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
          </div>
        ))}
      </div>

      <div className="card settings-sec">
        <div className="eyebrow">Rosters</div>
        <label htmlFor="ar">Active roster</label>
        <select id="ar" value={s.activeRosterId} onChange={(e) => s.setActiveRoster(e.target.value)} disabled={!!locked}>
          {s.rosters.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        {locked && <p className="hint mt">A tournament has locked the roster. Finish it in History to change rosters.</p>}
        <div className="heropick mt">
          {[0, 1, 2].map((i) => (
            <button key={i} className="btn sm block" disabled={!!locked} onClick={() => setPicking({ slot: i, mode: 'edit' })} style={{ gap: 6, padding: '4px 8px', justifyContent: 'flex-start' }}>
              <Face id={roster.heroIds[i]} size="xs" /><span style={{ fontSize: 13, lineHeight: 1 }}>{heroName(roster.heroIds[i])}</span>
            </button>
          ))}
        </div>
        <label htmlFor="rn">Rename</label>
        <input id="rn" key={roster.id} defaultValue={roster.name} onBlur={(e) => s.renameRoster(roster.id, e.target.value)} disabled={!!locked} />
        <label>Familiarity (1 = new, 5 = main)</label>
        {roster.heroIds.map((h) => (
          <div className="spread" key={h} style={{ marginBottom: 8 }}>
            <span className="row"><Face id={h} size="s" /><b>{heroName(h)}</b></span>
            <div className="seg3" style={{ gridTemplateColumns: 'repeat(5,34px)', gap: 5, padding: 0 }}>
              {[1, 2, 3, 4, 5].map((n) => <button key={n} className={(s.familiarity[h] ?? 3) === n ? 'on' : ''} style={{ minHeight: 34, padding: 0 }} onClick={() => s.setFamiliarity(h, n)} aria-label={`${heroName(h)} familiarity ${n}`}>{n}</button>)}
            </div>
          </div>
        ))}
        <div className="sub-h">New roster</div>
        <div className="row"><input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Roster name" aria-label="New roster name" /></div>
        <div className="heropick mt">
          {[0, 1, 2].map((i) => (
            <button key={i} className="btn sm block" style={{ gap: 6, padding: '4px 8px', justifyContent: 'flex-start' }} onClick={() => setPicking({ slot: i, mode: 'new' })}>
              {draftHeroes[i] ? <><Face id={draftHeroes[i]} size="xs" /><span style={{ fontSize: 13, lineHeight: 1 }}>{heroName(draftHeroes[i])}</span></> : <span style={{ fontSize: 13, opacity: 0.7 }}>Hero {i + 1}</span>}
            </button>
          ))}
        </div>
        <div className="rowbtns mt">
          <button className="btn gold sm" disabled={draftHeroes.filter(Boolean).length !== 3 || new Set(draftHeroes).size !== 3} onClick={() => { s.createRoster(newName, draftHeroes); setDraftHeroes([]); setNewName(''); s.notify('Roster created'); }}>Save roster</button>
          <button className="btn danger sm" disabled={s.rosters.length <= 1 || !!locked} onClick={() => { if (confirm(`Delete "${roster.name}"?`)) s.deleteRoster(roster.id); }}>Delete this roster</button>
        </div>
      </div>

      <div className="card settings-sec">
        <div className="eyebrow">Strategy</div>
        <div className="mt"><Seg value={s.prefs.mode} options={MODES} onChange={(m) => s.setMode(m)} /></div>
        <p className="hint mt">Safe weighs the worst case 80/20 against the average. Balanced is 55/45. Aggressive is 20% worst, 50% average, 30% best.</p>
        <Switch title="Allow mirror matches" desc="When off, a hero is never scored against its own mirror." checked={s.prefs.mirrorsAllowed} onChange={(v) => s.setPrefs({ mirrorsAllowed: v })} />
        <Switch title="Use tier-list prior" desc="Fill missing matchups from the published tier gap (7 points per tier, low confidence). Off = neutral 50 with a warning." checked={s.prefs.useTierPrior} onChange={(v) => s.setPrefs({ useTierPrior: v })} />
        <Switch title="Advanced game theory" desc="Show mixed-strategy equilibrium for the ban and final pick. Hidden by default." checked={s.prefs.advancedGameTheory} onChange={(v) => s.setPrefs({ advancedGameTheory: v })} />
        <Switch title="Skip the My Team screen" desc="Open straight on opponent selection." checked={s.prefs.skipTeamScreen} onChange={(v) => s.setPrefs({ skipTeamScreen: v })} />
        <Switch title="Preparation mode" desc="For events that forbid electronic aids during rounds: switches the live draft assistant off. Use Matchups, Heroes and the printable sheet beforehand." checked={s.prefs.prepMode} onChange={(v) => s.setPrefs({ prepMode: v })} />
        <p className="hint mt">Tournament format: Bring 3, Ban 1, Pick 1. Always check that your organizer allows electronic assistance.</p>
      </div>

      <div className="card settings-sec">
        <div className="eyebrow">Matchup data</div>
        <div className="kvs mt">
          <div className="kv"><span>Built-in database</span><b>{BUILTIN_DB.databaseVersion}</b></div>
          <div className="kv"><span>Last research update</span><b>{BUILTIN_DB.lastResearchUpdate ?? '-'}</b></div>
          <div className="kv"><span>Imported database</span><b>{importedDb ? `${importedDb.databaseVersion} (${importedDb.matchups.length})` : 'none'}</b></div>
          <div className="kv"><span>Pairs with recorded games</span><b>{BUILTIN_DB.matchups.filter((m) => (m.sampleSize ?? 0) > 0).length} of 990</b></div>
          <div className="kv"><span>Games used</span><b>{WINRATE_META.rowsUsed.toLocaleString()}</b></div>
          <div className="kv"><span>Games from</span><b>{WINRATE_META.firstMatch} to {WINRATE_META.lastMatch}</b></div>
          <div className="kv"><span>Your overrides</span><b>{overrides.length}</b></div>
        </div>
        <div className="rowbtns mt">
          <button className="btn sm" onClick={() => dbFile.current?.click()}>Import matchup JSON</button>
          <button className="btn danger sm" disabled={!importedDb} onClick={() => { s.restoreOriginalDb(); s.notify('Original database restored'); }}>Restore original</button>
        </div>
        <input ref={dbFile} type="file" accept="application/json,.json" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
          try { const r = s.importMatchupDb(await readJson(f)); setMsg(r.ok ? [`Imported ${r.count} matchups. Your overrides were not touched.`] : ['Import rejected, nothing was changed:', ...r.errors]); }
          catch { setMsg(['That file is not valid JSON.']); }
        }} />
        {msg.length > 0 && <div className="banner mt"><span>{msg.map((m, i) => <div key={i}>{m}</div>)}</span></div>}
        {overrides.length > 0 && (
          <>
            <div className="sub-h">Your overrides</div>
            <div className="list">
              {overrides.map(([k, v]) => { const [a, b] = k.split('|'); return (
                <div className="item" key={k}>
                  <button className="row grow" style={{ color: 'inherit' }} onClick={() => setCell({ me: a, them: b })}><Face id={a} size="xs" /><span className="name">{heroName(a)} vs {heroName(b)}</span></button>
                  <b>{v}</b>
                  <button className="btn xs danger" onClick={() => s.setOverride(a, b, null)}>Reset</button>
                </div>); })}
            </div>
            <button className="btn danger sm mt" onClick={() => { if (confirm('Reset all personal overrides?')) s.resetAllOverrides(); }}>Reset all overrides</button>
          </>
        )}
      </div>

      <div className="card settings-sec">
        <div className="eyebrow">Hero artwork</div>
        <p className="hint">Pictures live in <code>public/assets/heroes/&lt;hero-id&gt;.webp</code>. You can also replace one here without touching the code; it is stored on this device.</p>
        <div className="row mt">
          <select value={artHero} onChange={(e) => setArtHero(e.target.value)} aria-label="Hero">
            {[...HEROES].sort((a, b) => a.name.localeCompare(b.name)).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
          <button className="btn sm" onClick={() => artFile.current?.click()}>Choose image</button>
          <button className="btn danger sm" disabled={!s.artUrls[artHero]} onClick={() => s.clearArt(artHero)}>Remove</button>
        </div>
        <input ref={artFile} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { await s.setArt(artHero, f); s.notify(`${HERO_BY_ID[artHero].name} artwork updated`); } }} />
      </div>

      <div className="card settings-sec">
        <div className="eyebrow">Backup</div>
        <div className="rowbtns mt">
          <button className="btn sm" onClick={async () => download(`dice-throne-matchup-backup-${new Date().toISOString().slice(0, 10)}.json`, await s.exportBackup())}>Export everything</button>
          <button className="btn sm" onClick={() => bkFile.current?.click()}>Restore backup</button>
          <button className="btn sm" disabled={!s.matches.length} onClick={() => download('dice-throne-matchup-history.csv', matchesToCsv(s.matches), 'text/csv')}>History CSV</button>
        </div>
        <input ref={bkFile} type="file" accept="application/json,.json" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
          try { const r = await s.importBackup(await readJson(f)); setMsg(r.ok ? ['Backup restored.'] : ['Backup rejected, nothing was changed:', ...r.errors]); } catch { setMsg(['That file is not valid JSON.']); }
        }} />
        <button className="btn danger sm mt" onClick={async () => { if (confirm('Erase ALL data on this device (rosters, history, overrides, artwork)? This cannot be undone.')) { await s.eraseEverything(); s.notify('Everything erased'); } }}>Erase all data</button>
      </div>

      <div className="card settings-sec">
        <div className="eyebrow">About and sources</div>
        <p className="hint">Dice Throne Matchup is a personal, unofficial fan-made utility. Dice Throne and its heroes belong to their owners. Matchup scores are strategic ratings, not win probabilities, and are only as good as the data behind them.</p>
        <ul className="bul">
          <li><a href={META_SOURCE.url} target="_blank" rel="noreferrer">{META_SOURCE.title}</a>, accessed {META_SOURCE.accessed}: tier list and one aggregate figure. {META_SOURCE.note}</li>
          <li>Hero list, complexity ratings and artwork: your DT Matrix app.</li>
        </ul>
        <p className="hint">Data classes: VERIFIED (plenty of recorded games), LIMITED DATA (small sample), EXPERT ESTIMATE (mechanics-based analysis), UNKNOWN (nothing). Observed win rates are shrunk toward a prior so a handful of games can never look decisive.</p>
      </div>

      <HeroPicker open={!!picking} title={`Choose hero ${picking ? picking.slot + 1 : ''}`}
        exclude={picking?.mode === 'new' ? draftHeroes.filter((_, i) => i !== picking.slot) : roster.heroIds.filter((_, i) => i !== picking?.slot)}
        onClose={() => setPicking(null)} onPick={(h) => picking && setSlot(picking.slot, h)} />
      <MatchupSheet me={cell?.me ?? null} them={cell?.them ?? null} onClose={() => setCell(null)} />
    </section>
  );
}
