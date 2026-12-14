import { useEffect, useMemo, useState } from 'react';
import { EXPANSIONS, HEROES, HERO_BY_ID, heroName } from '../data/heroes';
import type { HeroId } from '../engine/types';
import { STEPS, type Step } from '../store/model';
import { useApp } from '../store/store';
import { Face, Portrait, Pips, Seg, Sheet, Square, useCtx } from './common';
import { HeroPicker } from './HeroPicker';
import { BanStep, BattleStep, PickStep } from './Analysis';

const PROGRESS: Array<{ step: Step; label: string }> = [
  { step: 'opp', label: 'Opponent' },
  { step: 'ban', label: 'Ban' },
  { step: 'oppban', label: 'Counter-Ban' },
  { step: 'pick', label: 'Pick' },
  { step: 'battle', label: 'Battle' },
];

function Progress() {
  const step = useApp((s) => s.draft.step);
  const goStep = useApp((s) => s.goStep);
  const cur = STEPS.indexOf(step);
  return (
    <nav className="progress" aria-label="Draft progress">
      {PROGRESS.map((p, i) => {
        const idx = STEPS.indexOf(p.step);
        const state = idx < cur ? 'done' : idx === cur ? 'now' : '';
        return (
          <button key={p.step} className={state} disabled={idx >= cur} onClick={() => goStep(p.step)} aria-current={idx === cur ? 'step' : undefined}
            aria-label={`${p.label}${idx < cur ? ', tap to go back and change' : ''}`}>
            <b>{i + 1}</b>{p.label}
          </button>
        );
      })}
    </nav>
  );
}

/* ------------------------------------------------------------------ STEP 1: MY TEAM */
function EditHero({ heroId, onClose }: { heroId: HeroId | null; onClose: () => void }) {
  const roster = useApp((s) => s.activeRoster());
  const setRosterHeroes = useApp((s) => s.setRosterHeroes);
  const familiarity = useApp((s) => s.familiarity);
  const roles = useApp((s) => s.roles);
  const setFam = useApp((s) => s.setFamiliarity);
  const setRole = useApp((s) => s.setRole);
  const [picking, setPicking] = useState(false);
  if (!heroId) return <Sheet open={false} onClose={onClose}>{null}</Sheet>;
  const f = familiarity[heroId] ?? 3;
  return (
    <>
      <Sheet open onClose={onClose} label="Edit hero">
        <h2 className="hl">{heroName(heroId)}</h2>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div style={{ width: 120, flex: 'none' }}><Portrait id={heroId} /></div>
          <div className="grow">
            {!roster.id.startsWith('tournament:') && <button className="btn block" onClick={() => setPicking(true)}>Replace hero</button>}
            {roster.id.startsWith('tournament:') && <p className="hint">Roster is locked for this tournament.</p>}
            <label>Your familiarity</label>
            <div className="seg3" style={{ gridTemplateColumns: 'repeat(5,1fr)', gap: 6, padding: 0 }}>
              {[1, 2, 3, 4, 5].map((n) => <button key={n} className={n === f ? 'on' : ''} onClick={() => setFam(heroId, n)} aria-label={`Familiarity ${n}`}>{n}</button>)}
            </div>
            <p className="hint mt">Adjusts recommendations slightly (-3 to +3 points). It never overrides matchup data.</p>
          </div>
        </div>
        <label htmlFor="role">Strategic role</label>
        <input id="role" defaultValue={roles[heroId] ?? ''} onBlur={(e) => setRole(heroId, e.target.value)} placeholder="e.g. Main hero. Aggressive damage dealer." />
        <button className="btn gold block mt2" onClick={onClose}>Done</button>
      </Sheet>
      <HeroPicker open={picking} title="Replace with" exclude={roster.heroIds} onClose={() => setPicking(false)}
        onPick={(id) => { setRosterHeroes(roster.id, roster.heroIds.map((h) => (h === heroId ? id : h))); onClose(); }} />
    </>
  );
}

function TeamStep() {
  const roster = useApp((s) => s.activeRoster());
  const rosters = useApp((s) => s.rosters);
  const setActive = useApp((s) => s.setActiveRoster);
  const familiarity = useApp((s) => s.familiarity);
  const roles = useApp((s) => s.roles);
  const startDraft = useApp((s) => s.startDraft);
  const prefs = useApp((s) => s.prefs);
  const setPrefs = useApp((s) => s.setPrefs);
  const [editing, setEditing] = useState<HeroId | null>(null);
  return (
    <section className="screen on pad">
      <div className="spread mb">
        <div className="eyebrow">My team</div>
        {rosters.length > 1 && (
          <select value={roster.id} onChange={(e) => setActive(e.target.value)} aria-label="Roster" style={{ width: 'auto', maxWidth: '60%' }}>
            {rosters.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        )}
      </div>
      <div className="team">
        {roster.heroIds.map((id) => (
          <div className="slot" key={id}>
            <Portrait id={id} />
            <div className="meta">
              <Pips value={familiarity[id] ?? 3} />
              <div className="role">{roles[id] || 'No role set'}</div>
              <button className="btn sm slotsmall" onClick={() => setEditing(id)}>Edit</button>
            </div>
          </div>
        ))}
      </div>
      <button className="fbtn mt2" onClick={startDraft} disabled={prefs.prepMode}>
        <span className="top">START NEW MATCH</span>
      </button>
      <label className="switch" style={{ marginTop: 6 }}>
        <span><span className="t">Skip this screen next time</span><div className="d">Go straight to choosing the opponent's heroes.</div></span>
        <input type="checkbox" checked={prefs.skipTeamScreen} onChange={(e) => setPrefs({ skipTeamScreen: e.target.checked })} />
      </label>
      <EditHero heroId={editing} onClose={() => setEditing(null)} />
    </section>
  );
}

/* ------------------------------------------------------------------ STEP 2: OPPONENT */
type SortKey = 'az' | 'exp' | 'recent' | 'freq';

function OppStep() {
  const draft = useApp((s) => s.draft);
  const usage = useApp((s) => s.usage);
  const toggle = useApp((s) => s.toggleOpp);
  const undo = useApp((s) => s.undoOpp);
  const clear = useApp((s) => s.clearOpp);
  const analyze = useApp((s) => s.analyze);
  const goStep = useApp((s) => s.goStep);
  const notify = useApp((s) => s.notify);
  const [q, setQ] = useState('');
  const [exp, setExp] = useState('All');
  const [sort, setSort] = useState<SortKey>('az');

  const list = useMemo(() => {
    let l = HEROES.filter((h) => (exp === 'All' || h.expansion === exp) && h.name.toLowerCase().includes(q.trim().toLowerCase()));
    if (sort === 'az') l = [...l].sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'exp') l = [...l].sort((a, b) => EXPANSIONS.indexOf(a.expansion) - EXPANSIONS.indexOf(b.expansion) || a.name.localeCompare(b.name));
    if (sort === 'recent') l = [...l].sort((a, b) => (usage[b.id]?.last ?? '').localeCompare(usage[a.id]?.last ?? '') || a.name.localeCompare(b.name));
    if (sort === 'freq') l = [...l].sort((a, b) => (usage[b.id]?.count ?? 0) - (usage[a.id]?.count ?? 0) || a.name.localeCompare(b.name));
    return l;
  }, [q, exp, sort, usage]);

  const recent = useMemo(() => Object.entries(usage).sort((a, b) => b[1].last.localeCompare(a[1].last)).slice(0, 6).map(([id]) => id), [usage]);
  const frequent = useMemo(() => Object.entries(usage).sort((a, b) => b[1].count - a[1].count).slice(0, 6).map(([id]) => id), [usage]);
  const tap = (id: HeroId) => { if (!toggle(id)) notify('You already picked three. Tap one to remove it.'); };
  const mine = draft.mine;

  return (
    <section className="screen on pad">
      <div className="sticky">
        <div className="selrow">
          {[0, 1, 2].map((i) => {
            const id = draft.opp[i];
            return (
              <button key={i} className={`selslot${id ? ' on' : ''}`} onClick={() => id && toggle(id)} aria-label={id ? `Remove ${heroName(id)}` : `Empty slot ${i + 1}`}>
                {id ? (<><Face id={id} size="l" /><span className="nm">{heroName(id)}</span></>) : i + 1}
              </button>
            );
          })}
          <div className="selbtns">
            <button className="btn xs" onClick={undo} disabled={!draft.opp.length}>Undo</button>
            <button className="btn xs danger" onClick={clear} disabled={!draft.opp.length}>Clear</button>
          </div>
        </div>
      </div>

      <div className="search"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" aria-label="Search heroes" inputMode="search" /></div>
      <div className="sortbar">{['All', ...EXPANSIONS].map((e) => <button key={e} className={exp === e ? 'on' : ''} onClick={() => setExp(e)}>{e}</button>)}</div>
      <Seg value={sort} onChange={setSort} options={[['az', 'A-Z'], ['exp', 'Expansion'], ['recent', 'Recent'], ['freq', 'Often']]} />

      {!q && exp === 'All' && recent.length > 0 && (
        <>
          <div className="shead"><b>Recent</b></div>
          <div className="hgrid" style={{ paddingBottom: 0 }}>{recent.map((id) => <HeroCell key={id} id={id} picked={draft.opp.indexOf(id)} mirror={mine.includes(id)} onTap={tap} />)}</div>
          <div className="shead"><b>Often faced</b></div>
          <div className="hgrid" style={{ paddingBottom: 0 }}>{frequent.map((id) => <HeroCell key={id} id={id} picked={draft.opp.indexOf(id)} mirror={mine.includes(id)} onTap={tap} />)}</div>
          <div className="shead"><b>All heroes</b></div>
        </>
      )}
      <div className="hgrid">{list.map((h) => <HeroCell key={h.id} id={h.id} picked={draft.opp.indexOf(h.id)} mirror={mine.includes(h.id)} onTap={tap} />)}</div>
      {!list.length && <div className="empty">No hero matches that search.</div>}

      <div className="footbar">
        <button className="btn gold block" style={{ minHeight: 56, fontSize: 22 }} disabled={draft.opp.length !== 3} onClick={analyze}>
          {draft.opp.length === 3 ? 'Analyze matchup' : `Pick ${3 - draft.opp.length} more`}
        </button>
        <button className="link mt" style={{ height: 34 }} onClick={() => goStep('team')}>My team</button>
      </div>
    </section>
  );
}

function HeroCell({ id, picked, mirror, onTap }: { id: HeroId; picked: number; mirror: boolean; onTap: (id: HeroId) => void }) {
  return (
    <button className={`hcell${picked >= 0 ? ' picked' : ''}`} onClick={() => onTap(id)} aria-pressed={picked >= 0} aria-label={heroName(id)}>
      <Square id={id} mirror={mirror} badge={picked >= 0 ? <span className="rank">{picked + 1}</span> : undefined} />
    </button>
  );
}

/* ------------------------------------------------------------------ STEP 4: WHO DID YOUR OPPONENT BAN? */
function OppBanStep() {
  const draft = useApp((s) => s.draft);
  const setOppBan = useApp((s) => s.setOppBan);
  const [chosen, setChosen] = useState<HeroId | null>(null);
  useEffect(() => {
    if (!chosen) return;
    const t = setTimeout(() => setOppBan(chosen, null), 650);
    return () => clearTimeout(t);
  }, [chosen, setOppBan]);
  return (
    <section className="screen on pad">
      <div className="eyebrow">Step 4</div>
      <h2 className="hl" style={{ fontSize: 28, margin: '4px 0 6px' }}>Who did your opponent ban?</h2>
      <p className="hint mb">Tap the hero that was removed from your roster.</p>
      <div className="team">
        {draft.mine.map((id) => (
          <button key={id} className="slot" onClick={() => !chosen && setChosen(id)} aria-label={`${heroName(id)} was banned`} style={{ color: 'inherit', textAlign: 'center' }}>
            <Portrait id={id} gone={chosen === id} />
          </button>
        ))}
      </div>
      <div className="mt2 card">
        <div className="eyebrow">You banned</div>
        <div className="row mt">{draft.myBan && <Face id={draft.myBan} size="m" />}<b className="hl" style={{ fontSize: 22 }}>{draft.myBan ? heroName(draft.myBan) : '-'}</b></div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ shell */
export function DraftScreen() {
  const draft = useApp((s) => s.draft);
  const prefs = useApp((s) => s.prefs);
  const startDraft = useApp((s) => s.startDraft);
  const setPrefs = useApp((s) => s.setPrefs);
  const resetDraft = useApp((s) => s.resetDraft);
  const ctx = useCtx();

  useEffect(() => {
    if (prefs.skipTeamScreen && draft.step === 'team' && !prefs.prepMode) startDraft();
  }, [prefs.skipTeamScreen, prefs.prepMode, draft.step, startDraft]);

  return (
    <>
      {prefs.prepMode && (
        <div className="banner info">
          <span><b>Preparation mode is on.</b> The live draft assistant is switched off so you can follow events that do not allow electronic help during rounds. Study in Matchups and Heroes, or print the reference sheet.
            <button className="link" style={{ marginLeft: 8, height: 30 }} onClick={() => setPrefs({ prepMode: false })}>Turn off</button></span>
        </div>
      )}
      {draft.step !== 'team' && !prefs.prepMode && <Progress />}
      {(draft.step === 'team' || prefs.prepMode) && <TeamStep />}
      {draft.step === 'opp' && !prefs.prepMode && <OppStep />}
      {draft.step === 'ban' && !prefs.prepMode && <BanStep ctx={ctx} />}
      {draft.step === 'oppban' && !prefs.prepMode && <OppBanStep />}
      {draft.step === 'pick' && !prefs.prepMode && <PickStep ctx={ctx} />}
      {draft.step === 'battle' && !prefs.prepMode && <BattleStep ctx={ctx} />}
      {draft.step !== 'team' && !prefs.prepMode && (
        <div className="center mt2"><button className="link" onClick={resetDraft}>Cancel this draft</button></div>
      )}
    </>
  );
}

export { HERO_BY_ID };
