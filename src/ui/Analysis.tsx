import { useMemo, useState } from 'react';
import { heroName, HERO_BY_ID } from '../data/heroes';
import { SOURCED_NOTES, TIER_LABEL } from '../data/meta';
import { evalHero, categorize, getCell } from '../engine/scoring';
import { recommendBan, recommendPick, LOW_QUALITY, type BanEval } from '../engine/draft';
import { explainPick } from '../engine/explain';
import { banGame, finalGame } from '../engine/gametheory';
import type { EngineContext, HeroId, Mode } from '../engine/types';
import { useApp } from '../store/store';
import { ConfTag, Face, Portrait, ScoreCell, Seg, Sheet, originLabel, pairNoteKey, threatClass } from './common';
import { guideFor } from './guide';
import { MatchupSheet } from './MatchupSheet';
import { RecordSheet } from './History';

const MODES: Array<[Mode, string]> = [['safe', 'Safe'], ['balanced', 'Balanced'], ['aggressive', 'Aggressive']];
const r0 = (n: number) => Math.round(n);

function ModeSwitch() {
  const mode = useApp((s) => s.prefs.mode);
  const setMode = useApp((s) => s.setMode);
  return (
    <div className="mb">
      <Seg value={mode} options={MODES} onChange={setMode} />
    </div>
  );
}

function PriorWarning({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className="banner">
      <span><b>Low-confidence data.</b> There are no recorded matchup results for most of these pairings yet, so scores lean on the published tier list. Treat this as a rough guide, not a verdict.</span>
    </div>
  );
}

/* ------------------------------------------------------------------ STEP 3: BAN */
export function BanStep({ ctx }: { ctx: EngineContext }) {
  const draft = useApp((s) => s.draft);
  const prefs = useApp((s) => s.prefs);
  const confirmBan = useApp((s) => s.confirmBan);
  const [manual, setManual] = useState<HeroId | null>(null);
  const [cellSheet, setCellSheet] = useState<{ me: HeroId; them: HeroId } | null>(null);
  const [showAll, setShowAll] = useState(false);

  const rec = useMemo(() => recommendBan(draft.mine, draft.opp, ctx), [draft.mine, draft.opp, ctx]);
  const selId = manual && rec.evals.some((e) => e.banned === manual) ? manual : rec.best.banned;
  const sel = rec.evals.find((e) => e.banned === selId) ?? rec.best;
  const isRec = sel.banned === rec.best.banned;
  const game = useMemo(() => (prefs.advancedGameTheory ? banGame(draft.mine, draft.opp, ctx) : null), [prefs.advancedGameTheory, draft.mine, draft.opp, ctx]);

  const worstSc = sel.scenarios.reduce((m, s) => (s.bestScore < m.bestScore ? s : m), sel.scenarios[0]);
  const bestSc = sel.scenarios.reduce((m, s) => (s.bestScore > m.bestScore ? s : m), sel.scenarios[0]);
  const adv = sel.banScore - 50;

  return (
    <section className="screen on pad">
      <ModeSwitch />
      <PriorWarning show={rec.best.quality < LOW_QUALITY} />

      <div className="reccard">
        <div className="eyebrow">{isRec ? 'Recommended ban' : 'Your ban (not the top recommendation)'}</div>
        <div className="top mt">
          <Portrait id={sel.banned} sel corner={isRec ? <span className="ctag gold l">TOP</span> : undefined} />
          <div>
            <h2 className="hl gold">{heroName(sel.banned)}</h2>
            <div className="kvs">
              <div className="kv"><span>Threat level</span><span className={`tag ${threatClass(sel.threat)}`} style={{ color: sel.threat === 'MODERATE' ? '#2B2200' : '#fff', fontFamily: 'var(--cond)', textTransform: 'uppercase', letterSpacing: '.7px' }}>{sel.threat}</span></div>
              <div className="kv"><span>Confidence</span><ConfTag c={rec.confidence} /></div>
              <div className="kv"><span>Ban score</span><b>{sel.banScore.toFixed(1)}</b></div>
            </div>
          </div>
        </div>
        {rec.tie && isRec && <div className="banner info mt"><span><b>Close call.</b> The top two bans are within half a point. Tie broken by {rec.tieBreak}.</span></div>}
        <div className="sub-h">Why ban this hero?</div>
        <ul className="bul">{sel.reasons.map((x, i) => <li key={i}>{x}</li>)}</ul>
        <div className="sub-h">Details</div>
        <div className="kvs">
          <div className="kv"><span>Strategic advantage</span><b>{adv >= 0 ? '+' : ''}{adv.toFixed(1)} · {categorize(sel.banScore).label}</b></div>
          <div className="kv"><span>Expected matchup value</span><b>{sel.avgScenario.toFixed(1)}</b></div>
          <div className="kv"><span>Worst-case scenario</span><b>{r0(sel.worstScenario)}</b></div>
        </div>
        <p className="hint" style={{ margin: '2px 0 6px' }}>If they ban {heroName(worstSc.oppBan)}, your best pick is {heroName(worstSc.pick.best.heroId)}.</p>
        <div className="kvs">
          <div className="kv"><span>Best-case scenario</span><b>{r0(sel.bestScenario)}</b></div>
        </div>
        <p className="hint" style={{ margin: '2px 0 6px' }}>If they ban {heroName(bestSc.oppBan)}, your best pick is {heroName(bestSc.pick.best.heroId)}.</p>
        <div className="kvs">
          <div className="kv"><span>Potential counter-ban</span><span className="row"><Face id={sel.counterBan} size="xs" /><b>{heroName(sel.counterBan)}</b></span></div>
        </div>
      </div>

      <div className="eyebrow mb">Other options</div>
      {rec.evals.map((e, i) => (
        <AltBan key={e.banned} e={e} rank={i + 1} selected={e.banned === sel.banned} onSelect={() => setManual(e.banned === rec.best.banned ? null : e.banned)} />
      ))}

      <details className="acc" open={showAll} onToggle={(e) => setShowAll((e.target as HTMLDetailsElement).open)}>
        <summary>All nine matchups</summary>
        <div className="in">
          <table className="mtbl">
            <thead><tr><th />{draft.opp.map((o) => <th key={o}><div className="mhead"><Face id={o} size="s" />{heroName(o)}</div></th>)}</tr></thead>
            <tbody>
              {draft.mine.map((m) => (
                <tr key={m}>
                  <td><span className="mrow"><Face id={m} size="s" /><span className="nm">{heroName(m)}</span></span></td>
                  {draft.opp.map((o) => <td key={o}><ScoreCell cell={getCell(m, o, ctx)} onClick={() => setCellSheet({ me: m, them: o })} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">Scores are strategic ratings from your side, 50 = even. They are not win probabilities. Tap a cell for details.</p>
        </div>
      </details>

      {game && (
        <details className="acc">
          <summary>Advanced: simultaneous ban game</summary>
          <div className="in">
            <p className="hint">Treats the three-by-three ban choice as a zero-sum game. Frequencies below are what a mixed strategy would do if you faced this same draft many times.</p>
            <div className="kvs mt">
              {game.opp.map((o, i) => (
                <div className="kv" key={o}><span>Ban {heroName(o)}</span><b>{r0(game.solution.rowStrategy[i] * 100)}% · exploitable by {game.exploitability[i].toFixed(1)}</b></div>
              ))}
              <div className="kv"><span>Game value</span><b>{game.solution.value.toFixed(1)}</b></div>
            </div>
            <p className="hint mt">{game.solution.pure ? 'A single ban is optimal here, so no mixing is needed.' : 'No single ban dominates, so mixing makes you harder to exploit.'}</p>
          </div>
        </details>
      )}

      <div className="footbar">
        <button className="btn gold block" style={{ minHeight: 56, fontSize: 22 }} onClick={() => confirmBan(sel.banned, rec.best.banned)}>Confirm ban: {heroName(sel.banned)}</button>
      </div>
      <MatchupSheet me={cellSheet?.me ?? null} them={cellSheet?.them ?? null} onClose={() => setCellSheet(null)} />
    </section>
  );
}

function AltBan({ e, rank, selected, onSelect }: { e: BanEval; rank: number; selected: boolean; onSelect: () => void }) {
  return (
    <button className={`alt${selected ? ' sel' : ''}`} onClick={onSelect} aria-pressed={selected}>
      <Portrait id={e.banned} corner={<span className="ctag slate l">#{rank}</span>} />
      <div>
        <div className="nm">{heroName(e.banned)}</div>
        <div className="hint">Threat {e.threat.toLowerCase()} · worst {r0(e.worstScenario)} · counter-ban {heroName(e.counterBan)}</div>
      </div>
      <div className="bignum">{e.banScore.toFixed(0)}<small>BAN SCORE</small></div>
    </button>
  );
}

/* ------------------------------------------------------------------ STEP 5: PICK */
export function PickStep({ ctx }: { ctx: EngineContext }) {
  const draft = useApp((s) => s.draft);
  const prefs = useApp((s) => s.prefs);
  const confirmPick = useApp((s) => s.confirmPick);
  const clearPick = useApp((s) => s.clearPick);
  const setOppPick = useApp((s) => s.setOppPick);
  const startDraft = useApp((s) => s.startDraft);
  const [manual, setManual] = useState<HeroId | null>(null);
  const [full, setFull] = useState(false);
  const [cellSheet, setCellSheet] = useState<{ me: HeroId; them: HeroId } | null>(null);

  const myTwo = draft.mine.filter((h) => h !== draft.oppBan);
  const oppTwo = draft.opp.filter((h) => h !== draft.myBan);
  const rec = useMemo(() => recommendPick(myTwo, oppTwo, ctx), [myTwo.join(), oppTwo.join(), ctx]);
  const { why, whyNot } = useMemo(() => explainPick(rec, ctx), [rec, ctx]);
  const selId = manual && myTwo.includes(manual) ? manual : rec.best.heroId;
  const sel = rec.evals.find((e) => e.heroId === selId) ?? rec.best;
  const other = rec.evals.find((e) => e.heroId !== sel.heroId) ?? null;
  const isRec = sel.heroId === rec.best.heroId;
  const overall = categorize(sel.avg);
  const selExplain = isRec ? why : explainPick({ ...rec, best: sel, alternative: other, tie: false }, ctx).why;

  const guides = oppTwo.map((o) => ({ o, g: guideFor(sel.heroId, o, ctx) }));
  const anyGuide = guides.some((x) => x.g.hasContent);
  const best = [...sel.cells].filter((c) => !c.excluded).sort((a, b) => b.score - a.score)[0];
  const worst = [...sel.cells].filter((c) => !c.excluded).sort((a, b) => a.score - b.score)[0];

  const myPick = draft.myPick;

  return (
    <section className="screen on pad">
      <ModeSwitch />
      <PriorWarning show={rec.confidence === 'low' && sel.cells.every((c) => c.origin === 'tier' || c.origin === 'unknown' || c.origin === 'mirror')} />

      {!myPick && (
        <>
          <div className="reccard">
            <div className="eyebrow">{isRec ? 'Recommended pick' : 'Your pick (not the top recommendation)'}</div>
            <div className="top mt">
              <Portrait id={sel.heroId} sel />
              <div>
                <h2 className="hl gold">{heroName(sel.heroId)}</h2>
                <div className="kvs">
                  <div className="kv"><span>Overall rating</span><b>{overall.label}</b></div>
                  <div className="kv"><span>Confidence</span><ConfTag c={rec.confidence} /></div>
                  <div className="kv"><span>Pick score</span><b>{sel.score.toFixed(1)}</b></div>
                </div>
              </div>
            </div>
            <div className="sub-h">Against each remaining hero</div>
            <div className="kvs">
              {sel.cells.map((c) => (
                <div className="kv" key={c.them} style={{ gap: 10 }}>
                  <span className="row" style={{ gap: 8 }}><Face id={c.them} size="xs" /><b style={{ fontWeight: 600 }}>{heroName(c.them)}</b></span>
                  <ScoreCell cell={c} onClick={() => setCellSheet({ me: sel.heroId, them: c.them })} />
                </div>
              ))}
            </div>
            {rec.tie && isRec && <div className="banner info mt"><span><b>Close call.</b> Tie broken by {rec.tieBreak}.</span></div>}
            <div className="sub-h">Why this pick?</div>
            <ul className="bul">{selExplain.map((x, i) => <li key={i}>{x}</li>)}</ul>
          </div>

          {other && (
            <button className={`alt${!isRec ? ' sel' : ''}`} style={{ gridTemplateColumns: '62px 1fr auto' }} onClick={() => setManual(other.heroId === rec.best.heroId ? null : other.heroId)}>
              <Portrait id={other.heroId} />
              <div>
                <div className="hint" style={{ textTransform: 'uppercase', fontWeight: 700 }}>{isRec ? 'Alternative' : 'Recommended'}</div>
                <div className="nm">{heroName(other.heroId)}</div>
                <ul className="bul" style={{ fontSize: 12.5 }}>{(isRec ? whyNot : why).slice(0, 2).map((x, i) => <li key={i}>{x}</li>)}</ul>
              </div>
              <div className="bignum">{other.score.toFixed(0)}<small>SCORE</small></div>
            </button>
          )}

          <div className="card">
            <div className="kvs">
              <div className="kv"><span>Best case</span><b>{best ? `${heroName(best.them)} · ${r0(best.score)}` : '-'}</b></div>
              <div className="kv"><span>Worst case</span><b>{worst ? `${heroName(worst.them)} · ${r0(worst.score)}` : '-'}</b></div>
            </div>
            <div className="sub-h">Tips for this pick</div>
            {anyGuide ? (
              <>
                {[['Most dangerous opposing ability', 'danger'], ['Suggested opening strategy', 'open'], ['Important status effects', 'status'], ['Card priorities', 'cards'], ['Dice manipulation priorities', 'dice'], ['Mistakes to avoid', 'mistakes']].map(([label, k]) => {
                  const rows = guides.map(({ o, g }) => {
                    const arr = k === 'danger' ? [...g.dangerous, ...(g.mine.mostDangerousAbility ? [g.mine.mostDangerousAbility] : [])]
                      : k === 'open' ? [...(g.mine.openingStrategy ?? []), ...g.myStrategy]
                      : k === 'status' ? [...g.statuses, ...(g.mine.statusEffects ?? [])]
                      : k === 'cards' ? [...g.cards, ...(g.mine.cardPriorities ?? [])]
                      : k === 'dice' ? (g.mine.dicePriorities ?? [])
                      : g.mistakes;
                    return { o, arr };
                  }).filter((x) => x.arr.length);
                  if (!rows.length) return null;
                  return (
                    <details className="acc" key={label}><summary>{label}</summary><div className="in">
                      {rows.map(({ o, arr }) => <div key={o}><b>vs {heroName(o)}</b><ul className="bul">{arr.map((x, i) => <li key={i}>{x}</li>)}</ul></div>)}
                    </div></details>
                  );
                })}
              </>
            ) : <p className="none">No researched tips for these matchups yet. After you pick, you can add your own notes to the matchup.</p>}
          </div>

          <div className="footbar">
            <button className="btn gold block" style={{ minHeight: 56, fontSize: 22 }} onClick={() => confirmPick(sel.heroId, rec.best.heroId)}>Confirm my pick: {heroName(sel.heroId)}</button>
            <div className="btnrow mt">
              <button className="btn" onClick={() => setFull(true)}>View full analysis</button>
              <button className="btn danger" onClick={startDraft}>Start new match</button>
            </div>
          </div>
        </>
      )}

      {myPick && (
        <>
          <div className="eyebrow">You picked</div>
          <div className="row mb"><Face id={myPick} size="m" /><b className="hl" style={{ fontSize: 26 }}>{heroName(myPick)}</b></div>
          <h2 className="hl" style={{ fontSize: 26, margin: '8px 0 4px' }}>Which hero did your opponent reveal?</h2>
          <p className="hint mb">Tap the hero they picked to open the battle guide.</p>
          <div className="team" style={{ gridTemplateColumns: 'repeat(2,1fr)' }}>
            {oppTwo.map((o) => <button key={o} className="slot" onClick={() => setOppPick(o)} style={{ color: 'inherit' }}><Portrait id={o} /></button>)}
          </div>
          <div className="center mt2"><button className="link" onClick={clearPick}>Change my pick</button></div>
        </>
      )}

      <FullAnalysis open={full} onClose={() => setFull(false)} myTwo={myTwo} oppTwo={oppTwo} ctx={ctx} showGame={prefs.advancedGameTheory} />
      <MatchupSheet me={cellSheet?.me ?? null} them={cellSheet?.them ?? null} onClose={() => setCellSheet(null)} />
    </section>
  );
}

function FullAnalysis({ open, onClose, myTwo, oppTwo, ctx, showGame }: { open: boolean; onClose: () => void; myTwo: HeroId[]; oppTwo: HeroId[]; ctx: EngineContext; showGame: boolean }) {
  const evals = useMemo(() => myTwo.map((h) => evalHero(h, oppTwo, ctx)), [myTwo, oppTwo, ctx]);
  const game = useMemo(() => (open && showGame ? finalGame(myTwo, oppTwo, ctx) : null), [open, showGame, myTwo, oppTwo, ctx]);
  return (
    <Sheet open={open} onClose={onClose} label="Full analysis">
      <h2 className="hl">Full analysis</h2>
      <table className="mtbl">
        <thead><tr><th />{oppTwo.map((o) => <th key={o}><div className="mhead"><Face id={o} size="s" />{heroName(o)}</div></th>)}</tr></thead>
        <tbody>
          {evals.map((e) => (
            <tr key={e.heroId}>
              <td><span className="mrow"><Face id={e.heroId} size="s" /><span className="nm">{heroName(e.heroId)}</span></span></td>
              {e.cells.map((c) => <td key={c.them}><ScoreCell cell={c} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="card mt">
        <table style={{ fontSize: 13 }}>
          <thead><tr><th>Hero</th><th className="num">Worst</th><th className="num">Avg</th><th className="num">Best</th><th className="num">Fam.</th><th className="num">Score</th></tr></thead>
          <tbody>
            {evals.map((e) => (
              <tr key={e.heroId}><td>{heroName(e.heroId)}</td><td className="num">{r0(e.worst)}</td><td className="num">{r0(e.avg)}</td><td className="num">{r0(e.best)}</td>
                <td className="num">{e.familiarityAdj > 0 ? '+' : ''}{e.familiarityAdj}</td><td className="num"><b>{e.score.toFixed(1)}</b></td></tr>
            ))}
          </tbody>
        </table>
        <p className="hint mt">Score = mode weighting of worst/average/best matchup + familiarity adjustment, clamped to 0-100. Mode: {ctx.settings.mode}.</p>
      </div>
      <div className="card">
        <div className="eyebrow">Where each number comes from</div>
        <ul className="bul">
          {evals.flatMap((e) => e.cells.map((c) => <li key={`${c.me}-${c.them}`}>{heroName(c.me)} vs {heroName(c.them)}: {originLabel(c)} · confidence {c.confidence}</li>))}
        </ul>
      </div>
      {game && (
        <div className="card">
          <div className="eyebrow">Advanced: mixed strategy for the final pick</div>
          <div className="kvs mt">
            {myTwo.map((m, i) => <div className="kv" key={m}><span>Pick {heroName(m)}</span><b>{r0(game.solution.rowStrategy[i] * 100)}% · exploitable by {game.exploitability[i].toFixed(1)}</b></div>)}
            <div className="kv"><span>Game value</span><b>{game.solution.value.toFixed(1)}</b></div>
          </div>
          <p className="hint mt">{game.solution.pure ? 'One pick is best whatever the opponent does.' : `No pure pick dominates. Playing ${heroName(myTwo[game.maximinIndex])} every time is predictable; mixing as above cannot be exploited.`}</p>
        </div>
      )}
    </Sheet>
  );
}

/* ------------------------------------------------------------------ STEP 6: BATTLE GUIDE */
export function BattleStep({ ctx }: { ctx: EngineContext }) {
  const draft = useApp((s) => s.draft);
  const startDraft = useApp((s) => s.startDraft);
  const notes = useApp((s) => s.matchupNotes);
  const setNote = useApp((s) => s.setMatchupNote);
  const [full, setFull] = useState(false);
  const [record, setRecord] = useState(false);
  const me = draft.myPick, them = draft.oppPick;
  if (!me || !them) return null;
  const cell = getCell(me, them, ctx);
  const cat = categorize(cell.score);
  const g = guideFor(me, them, ctx);
  const e = g.entry;
  const observed = e && e.observedWinRate !== null && e.sampleSize ? `${Math.round((e.heroA === me ? e.observedWinRate : 1 - e.observedWinRate) * 100)}% over ${e.sampleSize} games` : null;
  const sourced = SOURCED_NOTES.filter((n) => n.heroId === me || n.heroId === them);
  const noteKey = pairNoteKey(me, them);

  const Block = ({ title, items }: { title: string; items?: string[] }) => (items && items.length ? <><div className="sub-h">{title}</div><ul className="bul">{items.map((x, i) => <li key={i}>{x}</li>)}</ul></> : null);
  const reminders = g.mine.doNotForget ?? [];

  return (
    <section className="screen on pad">
      <div className="vsline">
        <Portrait id={me} sel />
        <div className="vsx">VS</div>
        <Portrait id={them} />
      </div>
      <Seg value={full ? 'full' : 'quick'} options={[['quick', 'Quick guide'], ['full', 'Full guide']]} onChange={(v) => setFull(v === 'full')} />

      <div className="card mt">
        <div className="eyebrow">Matchup overview</div>
        <div className="kvs mt">
          <div className="kv"><span>Rating</span><b>{cat.label} · {r0(cell.score)}</b></div>
          <div className="kv"><span>Confidence</span><ConfTag c={cell.confidence} /></div>
          <div className="kv"><span>Data</span><b>{originLabel(cell)}</b></div>
          <div className="kv"><span>Recorded win rate</span><b>{observed ?? 'No recorded games'}</b></div>
        </div>
        {g.mine.summary
          ? <p className="mt">{g.mine.summary}</p>
          : <p className="none mt">No researched summary for this matchup yet.</p>}
        {(cell.origin === 'tier' || cell.origin === 'unknown') && <div className="banner mt"><span><b>Low confidence.</b> This rating only reflects the tier gap ({TIER_LABEL[HERO_BY_ID[me].tier]} vs {TIER_LABEL[HERO_BY_ID[them].tier]}), not recorded results.</span></div>}
      </div>

      {reminders.length > 0 && <div className="card"><div className="eyebrow">Do not forget</div><ul className="bul">{reminders.slice(0, 5).map((x, i) => <li key={i}>{x}</li>)}</ul></div>}

      {full && (
        <div className="card">
          <Block title="Early game" items={g.mine.early} />
          <Block title="Mid game" items={g.mine.mid} />
          <Block title="End game" items={g.mine.end} />
          <Block title="What to watch out for" items={[...(g.mine.watchOut ?? []), ...g.dangerous]} />
          <Block title="Key interactions" items={g.keyInteractions} />
          <Block title="Priority status effects" items={g.statuses} />
          <Block title="Recommended cards" items={g.cards} />
          <Block title="Common mistakes" items={g.mistakes} />
          {!g.hasContent && <p className="none">Early, mid and end-game guidance has not been researched and verified for this matchup yet, so nothing is shown rather than guessing.</p>}
        </div>
      )}

      {sourced.length > 0 && (
        <div className="card"><div className="eyebrow">From the Academy meta article</div>
          <ul className="bul">{sourced.map((n, i) => <li key={i}><b>{n.heroId ? heroName(n.heroId) : ''}:</b> {n.text}</li>)}</ul>
        </div>
      )}

      <div className="card">
        <div className="eyebrow">Your notes for this matchup</div>
        <textarea defaultValue={notes[noteKey] ?? ''} key={noteKey} onBlur={(ev) => setNote(noteKey, ev.target.value)} placeholder="What worked? What to remember next time?" />
      </div>

      <div className="btnrow">
        <button className="btn gold" onClick={() => setRecord(true)}>Record result</button>
        <button className="btn" onClick={startDraft}>Start new match</button>
      </div>
      <RecordSheet open={record} onClose={() => setRecord(false)} fromDraft />
    </section>
  );
}
