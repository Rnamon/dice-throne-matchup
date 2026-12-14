import { useState } from 'react';
import { HERO_BY_ID, heroName } from '../data/heroes';
import { TIER_LABEL } from '../data/meta';
import type { HeroId } from '../engine/types';
import { categorize, getCell, pairKey } from '../engine/scoring';
import { useApp } from '../store/store';
import { ConfTag, DATA_LABEL, Face, ScoreCell, Sheet, originLabel, pairNoteKey, useCtx } from './common';
import { guideFor } from './guide';

function List({ title, items }: { title: string; items: string[] | undefined }) {
  if (!items || !items.length) return null;
  return (<><div className="sub-h">{title}</div><ul className="bul">{items.map((x, i) => <li key={i}>{x}</li>)}</ul></>);
}

/** One matchup in full: score, data quality, researched guide (if any), personal override and note. */
export function MatchupSheet({ me, them, onClose }: { me: HeroId | null; them: HeroId | null; onClose: () => void }) {
  const ctx = useCtx();
  const overrides = useApp((s) => s.overrides);
  const setOverride = useApp((s) => s.setOverride);
  const notes = useApp((s) => s.matchupNotes);
  const setNote = useApp((s) => s.setMatchupNote);
  const notify = useApp((s) => s.notify);
  const [draft, setDraft] = useState<string>('');
  if (!me || !them) return <Sheet open={false} onClose={onClose}>{null}</Sheet>;

  const cell = getCell(me, them, ctx);
  const cat = categorize(cell.score);
  const g = guideFor(me, them, ctx);
  const hasOverride = overrides[pairKey(me, them)] !== undefined;
  const noteKey = pairNoteKey(me, them);

  return (
    <Sheet open onClose={onClose} label="Matchup">
      <div className="vsline">
        <div className="center"><Face id={me} size="l" /><div className="hl" style={{ fontSize: 18, marginTop: 6 }}>{heroName(me)}</div></div>
        <div className="vsx">VS</div>
        <div className="center"><Face id={them} size="l" /><div className="hl" style={{ fontSize: 18, marginTop: 6 }}>{heroName(them)}</div></div>
      </div>
      <div className="card">
        <div className="spread">
          <div><div className="eyebrow">{heroName(me)} rating</div><div className="hl" style={{ fontSize: 22 }}>{cat.label}</div></div>
          <ScoreCell cell={cell} showQuality={false} />
        </div>
        <div className="kvs mt">
          <div className="kv"><span>Data</span><b>{originLabel(cell)}</b></div>
          <div className="kv"><span>Confidence</span><ConfTag c={cell.confidence} /></div>
          <div className="kv"><span>Classification</span><b>{DATA_LABEL[cell.dataType]}</b></div>
          <div className="kv"><span>Tiers</span><b>{TIER_LABEL[HERO_BY_ID[me].tier]} vs {TIER_LABEL[HERO_BY_ID[them].tier]}</b></div>
          {g.entry?.lastUpdated && <div className="kv"><span>Last updated</span><b>{g.entry.lastUpdated}</b></div>}
          <div className="kv"><span>Rules version</span><b>{g.entry?.rulesVersion ?? 'not specified'}</b></div>
        </div>
        {(cell.origin === 'tier' || cell.origin === 'unknown') && (
          <div className="banner mt"><span><b>Low confidence.</b> {cell.origin === 'tier' ? 'No recorded matchup data. This number only reflects the tier gap between the two heroes.' : 'No data at all, so this is a neutral 50.'}</span></div>
        )}
      </div>

      {g.hasContent ? (
        <div className="card">
          <div className="eyebrow">Researched notes</div>
          {g.mine.summary && <p>{g.mine.summary}</p>}
          <List title={`${heroName(me)} advantages`} items={g.myAdvantages} />
          <List title={`${heroName(them)} advantages`} items={g.theirAdvantages} />
          <List title="Strategy" items={g.myStrategy} />
          <List title="Key interactions" items={g.keyInteractions} />
          <List title="Dangerous abilities" items={g.dangerous} />
          <List title="Priority status effects" items={g.statuses} />
          <List title="Recommended cards" items={g.cards} />
          <List title="Common mistakes" items={g.mistakes} />
        </div>
      ) : (
        <div className="card"><div className="eyebrow">Researched notes</div><p className="none">Nothing has been researched and verified for this matchup yet. Your own notes below are kept on this device.</p></div>
      )}

      {g.sources.length > 0 && (
        <div className="card"><div className="eyebrow">Sources</div>
          <ul className="bul">{g.sources.map((s, i) => <li key={i}>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> : s.title}{s.accessed ? ` (accessed ${s.accessed})` : ''}{s.note ? ` - ${s.note}` : ''}</li>)}</ul>
        </div>
      )}

      <div className="card">
        <div className="eyebrow">Your rating (personal override)</div>
        <p className="hint">Score for {heroName(me)} against {heroName(them)}, 0-100, 50 = even. The original rating stays untouched underneath.</p>
        <div className="row mt">
          <input type="number" min={0} max={100} inputMode="numeric" placeholder={String(Math.round(cell.score))} value={draft}
            onChange={(e) => setDraft(e.target.value)} aria-label="Override score" />
          <button className="btn gold sm" onClick={() => {
            const n = Number(draft);
            if (draft.trim() === '' || !Number.isFinite(n) || n < 0 || n > 100) { notify('Enter a number from 0 to 100'); return; }
            setOverride(me, them, n); setDraft(''); notify('Override saved');
          }}>Save</button>
          {hasOverride && <button className="btn danger sm" onClick={() => { setOverride(me, them, null); notify('Original rating restored'); }}>Reset</button>}
        </div>
        <label htmlFor="mnote">Personal note</label>
        <textarea id="mnote" defaultValue={notes[noteKey] ?? ''} key={noteKey} onBlur={(e) => setNote(noteKey, e.target.value)} placeholder="Things you learned playing this matchup" />
      </div>
    </Sheet>
  );
}
