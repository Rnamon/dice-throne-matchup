import { useMemo, useState } from 'react';
import { EXPANSIONS, HEROES, HERO_BY_ID, heroName } from '../data/heroes';
import { SOURCED_NOTES, META_SOURCE, TIER_LABEL } from '../data/meta';
import { heroRecord } from '../data/winrates';
import type { HeroId, Tier } from '../engine/types';
import { getCell } from '../engine/scoring';
import { useApp } from '../store/store';
import { Face, Portrait, ScoreCell, Seg, Sheet, Square, useCtx } from './common';
import { MatchupSheet } from './MatchupSheet';

const TIERS: Array<Tier | 'all'> = ['all', 'meta', 'reliable', 'situational', 'struggles'];

function Profile({ id, onClose }: { id: HeroId | null; onClose: () => void }) {
  const ctx = useCtx();
  const roster = useApp((s) => s.activeRoster());
  const familiarity = useApp((s) => s.familiarity);
  const setFam = useApp((s) => s.setFamiliarity);
  const roles = useApp((s) => s.roles);
  const notes = useApp((s) => s.heroNotes);
  const setNote = useApp((s) => s.setHeroNote);
  const [compare, setCompare] = useState(false);
  const [cell, setCell] = useState<{ me: HeroId; them: HeroId } | null>(null);

  const rows = useMemo(() => {
    if (!id) return { best: [], worst: [] };
    const all = HEROES.filter((h) => h.id !== id).map((h) => getCell(id, h.id, ctx)).sort((a, b) => b.score - a.score);
    return { best: all.slice(0, 3), worst: all.slice(-3).reverse() };
  }, [id, ctx]);

  if (!id) return <Sheet open={false} onClose={onClose}>{null}</Sheet>;
  const h = HERO_BY_ID[id];
  const rec = heroRecord(id);
  const sourced = SOURCED_NOTES.filter((n) => n.heroId === id);
  const f = familiarity[id] ?? 3;
  const NR = <span className="none">Not researched yet</span>;

  return (
    <>
      <Sheet open onClose={onClose} label={h.name}>
        <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}>
          <div style={{ width: 128, flex: 'none' }}><Portrait id={id} sel /></div>
          <div className="grow">
            <h2 className="hl gold" style={{ fontSize: 30 }}>{h.name}</h2>
            <div className="kvs mt">
              <div className="kv"><span>Expansion</span><b>{h.expansion}</b></div>
              <div className="kv"><span>Complexity</span><b>{h.complexity} / 6</b></div>
              <div className="kv"><span>Tier</span><b>{TIER_LABEL[h.tier]}</b></div>
              <div className="kv"><span>Win rate (all recorded games)</span><b>{rec ? `${(rec.winRate * 100).toFixed(1)}%` : 'No data'}</b></div>
              <div className="kv"><span>Recorded games</span><b>{rec ? rec.games.toLocaleString() : 0}</b></div>
            </div>
          </div>
        </div>
        <button className="btn gold block mt2" onClick={() => setCompare(!compare)}>{compare ? 'Hide comparison' : 'Compare against my team'}</button>
        {compare && (
          <div className="card mt">
            <div className="eyebrow">{h.name} against your roster</div>
            <div className="kvs mt">
              {roster.heroIds.map((m) => (
                <div className="kv" key={m} style={{ gap: 10 }}>
                  <span className="row" style={{ gap: 8 }}><Face id={m} size="xs" /><b style={{ fontWeight: 600 }}>{heroName(m)}</b></span>
                  <ScoreCell cell={getCell(id, m, ctx)} onClick={() => setCell({ me: id, them: m })} />
                </div>
              ))}
            </div>
            <p className="hint mt">Scores are from {h.name}'s side. Above 50 means {h.name} is favoured.</p>
          </div>
        )}

        <div className="card mt">
          <div className="eyebrow">Your familiarity</div>
          <div className="seg3 mt" style={{ gridTemplateColumns: 'repeat(5,1fr)', gap: 6, padding: 0 }}>
            {[1, 2, 3, 4, 5].map((n) => <button key={n} className={n === f ? 'on' : ''} onClick={() => setFam(id, n)} aria-label={`Familiarity ${n}`}>{n}</button>)}
          </div>
          <label htmlFor="hn">Personal notes</label>
          <textarea id="hn" key={id} defaultValue={notes[id] ?? ''} onBlur={(e) => setNote(id, e.target.value)} placeholder={`Notes about ${h.name}`} />
        </div>

        <div className="card">
          <div className="kvs">
            <div className="kv"><span>Strategic archetype</span>{roles[id] ? <b style={{ textAlign: 'right' }}>{roles[id]}</b> : NR}</div>
            <div className="kv"><span>Important status effects</span>{NR}</div>
            <div className="kv"><span>Important upgrades</span>{NR}</div>
            <div className="kv"><span>Playing as this hero</span>{NR}</div>
            <div className="kv"><span>Playing against this hero</span>{NR}</div>
          </div>
        </div>

        <div className="card">
          <div className="eyebrow">Strengths and weaknesses (sourced)</div>
          {sourced.length ? <ul className="bul">{sourced.map((n, i) => <li key={i}>{n.text}</li>)}</ul> : <p className="none">Nothing sourced for this hero yet.</p>}
          {sourced.length > 0 && <p className="hint">From <a href={META_SOURCE.url} target="_blank" rel="noreferrer">Dice Throne Academy - Current Meta</a>, accessed {META_SOURCE.accessed}.</p>}
        </div>

        <div className="card">
          <div className="eyebrow">Preferred and difficult matchups</div>
          <p className="hint">Based on the current data, which is mostly the tier prior. Tap one for details.</p>
          <div className="sub-h">Preferred</div>
          <div className="rowbtns">{rows.best.map((c) => <button key={c.them} className="hero" onClick={() => setCell({ me: id, them: c.them })}><Face id={c.them} size="xs" />{heroName(c.them)} · {Math.round(c.score)}</button>)}</div>
          <div className="sub-h">Difficult</div>
          <div className="rowbtns">{rows.worst.map((c) => <button key={c.them} className="hero" onClick={() => setCell({ me: id, them: c.them })}><Face id={c.them} size="xs" />{heroName(c.them)} · {Math.round(c.score)}</button>)}</div>
        </div>
      </Sheet>
      <MatchupSheet me={cell?.me ?? null} them={cell?.them ?? null} onClose={() => setCell(null)} />
    </>
  );
}

export function HeroesScreen() {
  const [q, setQ] = useState('');
  const [exp, setExp] = useState('All');
  const [tier, setTier] = useState<Tier | 'all'>('all');
  const [open, setOpen] = useState<HeroId | null>(null);
  const familiarity = useApp((s) => s.familiarity);
  const list = useMemo(() => HEROES.filter((h) => (exp === 'All' || h.expansion === exp) && (tier === 'all' || h.tier === tier) && h.name.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name)), [q, exp, tier]);
  return (
    <section className="screen on pad">
      <div className="search"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the encyclopedia" aria-label="Search heroes" inputMode="search" /></div>
      <div className="sortbar">{['All', ...EXPANSIONS].map((e) => <button key={e} className={exp === e ? 'on' : ''} onClick={() => setExp(e)}>{e}</button>)}</div>
      <Seg value={tier} onChange={setTier} options={TIERS.map((t) => [t, t === 'all' ? 'All tiers' : TIER_LABEL[t]] as [Tier | 'all', string])} />
      <div className="hgrid mt">
        {list.map((h) => (
          <button className="hcell" key={h.id} onClick={() => setOpen(h.id)} aria-label={h.name}>
            <Square id={h.id} badge={(familiarity[h.id] ?? 3) !== 3 ? <span className="hbadge w" style={{ background: 'var(--gold-face)', color: '#4A2804', textShadow: 'none' }}>{familiarity[h.id]}</span> : undefined} />
          </button>
        ))}
      </div>
      {!list.length && <div className="empty">No hero matches.</div>}
      <p className="hint center mt2">{HEROES.length} heroes · tiers from the Dice Throne Academy meta article</p>
      <Profile id={open} onClose={() => setOpen(null)} />
    </section>
  );
}
