import { useMemo, useState } from 'react';
import { HEROES, EXPANSIONS, heroName } from '../data/heroes';
import { TIER_LABEL, TIER_RANK } from '../data/meta';
import { categorize, cellQuality, getCell } from '../engine/scoring';
import type { CellScore, HeroId } from '../engine/types';
import { useApp } from '../store/store';
import { Face, ScoreCell, Seg, useCtx } from './common';
import { MatchupSheet } from './MatchupSheet';

type Sort = 'name' | 'exp' | 'threat' | 'ban' | 'worst' | 'best' | 'conf' | 'global';
const SORTS: Array<[Sort, string]> = [['name', 'Name'], ['exp', 'Expansion'], ['threat', 'Threat'], ['ban', 'Ban priority'], ['worst', 'Worst for me'], ['best', 'Best for me'], ['conf', 'Confidence'], ['global', 'Global tier']];

const LEGEND: Array<[string, string, string]> = [
  ['c-extremely-favorable', '71+', 'Extremely favorable'], ['c-favorable', '61-70', 'Favorable'], ['c-slightly-favorable', '54-60', 'Slightly favorable'], ['c-even', '47-53', 'Even'],
  ['c-slightly-unfavorable', '40-46', 'Slightly unfavorable'], ['c-unfavorable', '30-39', 'Unfavorable'], ['c-extremely-unfavorable', '0-29', 'Extremely unfavorable'],
];

export function MatchupsScreen() {
  const ctx = useCtx();
  const roster = useApp((s) => s.activeRoster());
  const [sort, setSort] = useState<Sort>('name');
  const [q, setQ] = useState('');
  const [cell, setCell] = useState<{ me: HeroId; them: HeroId } | null>(null);
  const mine = roster.heroIds;

  const rows = useMemo(() => {
    const out = HEROES.filter((h) => h.name.toLowerCase().includes(q.trim().toLowerCase())).map((h) => {
      const cells: CellScore[] = mine.map((m) => getCell(m, h.id, ctx));
      const live = cells.filter((c) => !c.excluded);
      const myScores = live.map((c) => c.score);
      const threats = myScores.map((s) => 100 - s);
      const avgThreat = threats.length ? threats.reduce((a, b) => a + b, 0) / threats.length : 50;
      const maxThreat = threats.length ? Math.max(...threats) : 50;
      return {
        h, cells,
        threat: avgThreat,
        ban: 0.6 * maxThreat + 0.4 * avgThreat, // heroes that crush ONE of mine count, not just a good average
        worst: myScores.length ? Math.min(...myScores) : 50,
        best: myScores.length ? Math.max(...myScores) : 50,
        conf: live.length ? live.reduce((s, c) => s + cellQuality(c), 0) / live.length : 0,
      };
    });
    const by: Record<Sort, (a: typeof out[number], b: typeof out[number]) => number> = {
      name: (a, b) => a.h.name.localeCompare(b.h.name),
      exp: (a, b) => EXPANSIONS.indexOf(a.h.expansion) - EXPANSIONS.indexOf(b.h.expansion) || a.h.name.localeCompare(b.h.name),
      threat: (a, b) => b.threat - a.threat,
      ban: (a, b) => b.ban - a.ban,
      worst: (a, b) => a.worst - b.worst,
      best: (a, b) => b.best - a.best,
      conf: (a, b) => b.conf - a.conf,
      global: (a, b) => TIER_RANK[b.h.tier] - TIER_RANK[a.h.tier] || a.h.name.localeCompare(b.h.name),
    };
    return out.sort((a, b) => by[sort](a, b) || a.h.name.localeCompare(b.h.name));
  }, [ctx, mine, q, sort]);

  const unknownCount = rows.reduce((n, r) => n + r.cells.filter((c) => c.origin === 'unknown' || c.origin === 'tier').length, 0);
  const total = rows.length * mine.length;

  return (
    <section className="screen on pad">
      <div className="spread mb">
        <div className="eyebrow">Matchup matrix</div>
        <button className="btn sm" onClick={() => window.print()}>Print sheet</button>
      </div>
      <div className="search"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter opponents" aria-label="Filter opponents" /></div>
      <div className="sortbar">{SORTS.map(([k, label]) => <button key={k} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{label}</button>)}</div>
      {unknownCount > total * 0.5 && (
        <div className="banner"><span><b>Mostly estimates.</b> {unknownCount} of {total} scores come from the tier prior or have no data. Hatched cells have no data at all; dashed cells are low confidence. Import matchup data or add your own ratings in a matchup to improve this.</span></div>
      )}
      <div className="card" style={{ padding: 8 }}>
        <table className="mtbl matrixmain wide">
          <thead>
            <tr><th style={{ textAlign: 'left' }}><div className="hint" style={{ textAlign: 'left', padding: '0 4px' }}>Opponent</div></th>
              {mine.map((m) => <th key={m}><div className="mhead"><Face id={m} size="s" />{heroName(m)}</div></th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.h.id}>
                <td><span className="mrow"><Face id={r.h.id} size="s" /><span style={{ minWidth: 0 }}><div className="nm">{r.h.name}</div><div className="sm">{TIER_LABEL[r.h.tier]} · {r.h.expansion}</div></span></span></td>
                {r.cells.map((c) => <td key={c.me}><ScoreCell cell={c} onClick={() => setCell({ me: c.me, them: c.them })} /></td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <div className="empty">No hero matches that filter.</div>}
      </div>
      <div className="card">
        <div className="eyebrow">How to read it</div>
        <div className="kvs mt">
          {LEGEND.map(([cls, range, label]) => <div className="kv" key={cls}><span className={`cell2 ${cls}`} style={{ minWidth: 70, minHeight: 28, flexDirection: 'row', gap: 6 }}><b style={{ fontSize: 14 }}>{range}</b></span><b style={{ fontWeight: 600 }}>{label}</b></div>)}
          <div className="kv"><span className="cell2 unk" style={{ minWidth: 70, minHeight: 28 }}><b style={{ fontSize: 14 }}>?</b></span><b style={{ fontWeight: 600 }}>No data (not the same as an even matchup)</b></div>
          <div className="kv"><span className="cell2 c-even low" style={{ minWidth: 70, minHeight: 28 }}><b style={{ fontSize: 14 }}>50</b></span><b style={{ fontWeight: 600 }}>Dashed outline = low confidence</b></div>
        </div>
        <p className="hint mt">Scores are strategic ratings from your hero's side, 50 = even. They are not win probabilities. Ban priority weights the opponent hero that beats any single one of your heroes hardest.</p>
      </div>
      <MatchupSheet me={cell?.me ?? null} them={cell?.them ?? null} onClose={() => setCell(null)} />
    </section>
  );
}

/** One-page printable reference. Hidden on screen, the only thing visible when printing. */
export function PrintSheet() {
  const ctx = useCtx();
  const roster = useApp((s) => s.activeRoster());
  const mine = roster.heroIds;
  const cls = (c: CellScore) => (c.excluded ? '' : c.origin === 'unknown' ? '' : `p-${categorize(c.score).short.toLowerCase()}`);
  return (
    <div className="printonly">
      <h1>Dice Throne Matchup - reference sheet</h1>
      <p>Roster: {mine.map(heroName).join(', ')} · Mode: {ctx.settings.mode} · {new Date().toISOString().slice(0, 10)}. Scores are strategic ratings from your hero's side (50 = even), not win probabilities. "~" marks scores that come only from the tier-list prior; "?" means no data. Unofficial fan-made tool: check your event's rules on electronic aids.</p>
      <table>
        <thead><tr><th>Opponent</th><th>Tier</th>{mine.map((m) => <th key={m}>{heroName(m)}</th>)}</tr></thead>
        <tbody>
          {[...HEROES].sort((a, b) => a.name.localeCompare(b.name)).map((h) => (
            <tr key={h.id}>
              <td>{h.name}</td><td>{TIER_LABEL[h.tier]}</td>
              {mine.map((m) => { const c = getCell(m, h.id, ctx); return <td key={m} className={cls(c)}>{c.excluded ? '-' : c.origin === 'unknown' ? '?' : `${c.origin === 'tier' ? '~' : ''}${Math.round(c.score)} ${categorize(c.score).short}`}</td>; })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export { Seg };
