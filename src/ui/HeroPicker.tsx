import { useMemo, useState } from 'react';
import { EXPANSIONS, HEROES } from '../data/heroes';
import type { HeroId } from '../engine/types';
import { Sheet, Square } from './common';

/** Full-height list of all heroes to choose one from. */
export function HeroPicker({ open, title, exclude = [], onPick, onClose }: { open: boolean; title: string; exclude?: HeroId[]; onPick: (id: HeroId) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [exp, setExp] = useState<string>('All');
  const list = useMemo(
    () => HEROES.filter((h) => (exp === 'All' || h.expansion === exp) && h.name.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name)),
    [q, exp],
  );
  return (
    <Sheet open={open} onClose={onClose} label={title}>
      <h2 className="hl">{title}</h2>
      <div className="search"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search heroes" aria-label="Search heroes" /></div>
      <div className="sortbar">{['All', ...EXPANSIONS].map((e) => <button key={e} className={exp === e ? 'on' : ''} onClick={() => setExp(e)}>{e}</button>)}</div>
      <div className="hgrid">
        {list.map((h) => (
          <button key={h.id} className={`hcell${exclude.includes(h.id) ? ' dim' : ''}`} disabled={exclude.includes(h.id)} onClick={() => { onPick(h.id); onClose(); }}>
            <Square id={h.id} />
          </button>
        ))}
      </div>
      {!list.length && <div className="empty">No hero matches that search.</div>}
    </Sheet>
  );
}
