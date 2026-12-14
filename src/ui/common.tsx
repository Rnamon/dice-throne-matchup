import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { HERO_BY_ID } from '../data/heroes';
import type { CellScore, Confidence, EngineContext, HeroId } from '../engine/types';
import { categorize } from '../engine/scoring';
import { makeContext, useApp } from '../store/store';

export const BASE = import.meta.env.BASE_URL;

export function useHeroImg(id: HeroId): string {
  const custom = useApp((s) => s.artUrls[id]);
  return custom ?? `${BASE}assets/heroes/${id}.webp`;
}

export function useCtx(): EngineContext {
  const importedDb = useApp((s) => s.importedDb);
  const overrides = useApp((s) => s.overrides);
  const familiarity = useApp((s) => s.familiarity);
  const prefs = useApp((s) => s.prefs);
  return useMemo(() => makeContext({ importedDb, overrides, familiarity, prefs }), [importedDb, overrides, familiarity, prefs]);
}

export const initials = (name: string) => name.split(/[\s-]+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

/** Hero artwork with an initials placeholder behind it, so a missing file never breaks the layout. */
export function HeroImg({ id }: { id: HeroId }) {
  const src = useHeroImg(id);
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  const h = HERO_BY_ID[id];
  return (
    <>
      <span className="ini">{h ? initials(h.name) : '?'}</span>
      {!bad && <img src={src} alt="" loading="lazy" draggable={false} onError={() => setBad(true)} />}
    </>
  );
}

export function Portrait({ id, sel, gone, children, corner }: { id: HeroId; sel?: boolean; gone?: boolean; children?: ReactNode; corner?: ReactNode }) {
  const h = HERO_BY_ID[id];
  return (
    <span className={`portrait${sel ? ' sel' : ''}${gone ? ' gone' : ''}`} style={{ ['--c' as string]: h?.color }}>
      <HeroImg id={id} />
      {corner}
      <span className="nm">{h?.name ?? id}</span>
      {gone && <span className="xmark" />}
      {children}
    </span>
  );
}

export function Square({ id, badge, mirror }: { id: HeroId; badge?: ReactNode; mirror?: boolean }) {
  const h = HERO_BY_ID[id];
  return (
    <span className="hsq" style={{ ['--c' as string]: h?.color }}>
      <HeroImg id={id} />
      {mirror && <span className="hbadge2 m">MIRROR</span>}
      {badge}
      <span className="nm">{h?.name}</span>
    </span>
  );
}

export function Face({ id, size = 's' }: { id: HeroId; size?: 'xs' | 's' | 'm' | 'l' }) {
  const h = HERO_BY_ID[id];
  return (
    <span className={`av ${size}`} style={{ ['--c' as string]: h?.color }}>
      <HeroImg id={id} />
    </span>
  );
}

export function Pips({ value }: { value: number }) {
  return (
    <span className="pips" aria-label={`Familiarity ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= value ? 'on' : ''} />)}
    </span>
  );
}

export function Sheet({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label?: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  return (
    <>
      <div className={`scrim${open ? ' on' : ''}`} onClick={onClose} />
      <div className={`sheet${open ? ' on' : ''}`} role="dialog" aria-modal="true" aria-label={label}>
        {open && <>
          <div className="grab" />
          <button className="shx" onClick={onClose} aria-label="Close">×</button>
          {children}
        </>}
      </div>
    </>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void; three?: boolean }) {
  return (
    <div className={options.length === 2 ? 'seg' : `seg3${options.length > 3 ? ` n${options.length}` : ''}`} style={options.length > 3 ? { gridTemplateColumns: `repeat(${options.length},minmax(0,1fr))` } : undefined}>
      {options.map(([v, label]) => (
        <button key={v} className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}

export const CONF_CLASS: Record<Confidence, string> = { high: 'cHigh', moderate: 'cMod', low: 'cLow' };
export const confLabel = (c: Confidence) => c.toUpperCase();

export function ConfTag({ c }: { c: Confidence }) {
  return <span className={`tag ${CONF_CLASS[c]}`}>{confLabel(c)}</span>;
}

export function threatClass(t: string) {
  return t === 'VERY HIGH' ? 'vh' : t === 'HIGH' ? 'h' : t === 'MODERATE' ? 'm' : 'l';
}

export const DATA_LABEL: Record<string, string> = { verified: 'VERIFIED', limited: 'LIMITED DATA', expert: 'EXPERT ESTIMATE', unknown: 'UNKNOWN' };

export function originLabel(c: CellScore): string {
  switch (c.origin) {
    case 'override': return 'YOUR OVERRIDE';
    case 'tier': return 'TIER PRIOR';
    case 'unknown': return 'NO DATA';
    case 'mirror': return 'MIRROR';
    case 'observed': return `${DATA_LABEL[c.dataType]}${c.sampleSize ? ` (${c.sampleSize} games)` : ''}`;
    default: return DATA_LABEL[c.dataType];
  }
}

/** A matchup score with its colour band, number and short text, so colour is never the only signal. */
export function ScoreCell({ cell, onClick, showQuality = true }: { cell: CellScore; onClick?: () => void; showQuality?: boolean }) {
  if (cell.excluded) return <span className="cell2 unk" title="Mirror matches are switched off"><b>-</b><i>N/A</i></span>;
  const cat = categorize(cell.score);
  const unknown = cell.origin === 'unknown';
  const lowConf = cell.confidence === 'low' && cell.origin !== 'mirror';
  const body = (
    <span className={`cell2 ${unknown ? 'unk' : `c-${cat.key}`}${lowConf && !unknown ? ' low' : ''}`} title={`${cat.label} - ${originLabel(cell)}`}>
      <b>{unknown ? '?' : Math.round(cell.score)}</b>
      <i>{unknown ? 'NO DATA' : cat.short}</i>
      {showQuality && !unknown && <i className="dq">{cell.origin === 'tier' ? 'PRIOR' : cell.origin === 'override' ? 'MINE' : cell.origin === 'mirror' ? '' : cell.dataType === 'verified' ? 'VERIF' : cell.dataType === 'limited' ? 'LIMIT' : 'EXPERT'}</i>}
    </span>
  );
  return onClick ? <button className="cellbtn" onClick={onClick} aria-label={`${cat.label}, ${Math.round(cell.score)}`}>{body}</button> : body;
}

export const pairNoteKey = (me: HeroId, them: HeroId) => `${me}>${them}`;

export function useToast() {
  return useApp((s) => s.notify);
}

export function download(filename: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
