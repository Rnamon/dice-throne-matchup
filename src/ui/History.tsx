import { useMemo, useState } from 'react';
import { heroName } from '../data/heroes';
import type { HeroId } from '../engine/types';
import { matchesToCsv, personalStats, type Tally } from '../engine/stats';
import type { MatchRecord, Result } from '../store/model';
import { useApp } from '../store/store';
import { Face, Seg, Sheet, download } from './common';
import { HeroPicker } from './HeroPicker';
import { goTab } from './nav';

const today = () => new Date().toISOString().slice(0, 10);

function HeroField({ label, value, onChange, exclude = [] }: { label: string; value: HeroId | null; onChange: (h: HeroId | null) => void; exclude?: HeroId[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn sm block" style={{ justifyContent: 'flex-start', gap: 6, padding: '4px 8px' }} onClick={() => setOpen(true)} aria-label={label}>
        {value ? <><Face id={value} size="xs" /><span style={{ fontSize: 13, textAlign: 'left', lineHeight: 1 }}>{heroName(value)}</span></> : <span style={{ fontSize: 13, opacity: 0.7 }}>{label}</span>}
      </button>
      <HeroPicker open={open} title={label} exclude={exclude} onClose={() => setOpen(false)} onPick={(h) => onChange(h)} />
    </>
  );
}

type Form = Omit<MatchRecord, 'id' | 'createdAt'>;

/** Record (or edit) a finished match. With fromDraft, every draft field is prefilled. */
export function RecordSheet({ open, onClose, fromDraft, editing }: { open: boolean; onClose: () => void; fromDraft?: boolean; editing?: MatchRecord | null }) {
  const draft = useApp((s) => s.draft);
  const tournaments = useApp((s) => s.tournaments);
  const activeTid = useApp((s) => s.activeTournamentId);
  const matches = useApp((s) => s.matches);
  const addMatch = useApp((s) => s.addMatch);
  const updateMatch = useApp((s) => s.updateMatch);
  const notify = useApp((s) => s.notify);

  const initial = useMemo<Form>(() => {
    if (editing) { const { id, createdAt, ...rest } = editing; void id; void createdAt; return rest; }
    const t = tournaments.find((x) => x.id === activeTid && !x.ended);
    const round = t ? matches.filter((m) => m.tournamentId === t.id).length + 1 : null;
    const d = fromDraft ? draft : null;
    const recB = d?.recommendedBan ?? null, recP = d?.recommendedPick ?? null;
    return {
      tournamentId: t?.id ?? null, tournamentName: t?.name ?? '', date: today(), round, opponentName: '',
      myRoster: d?.mine ?? [], oppRoster: d?.opp ?? [], myBan: d?.myBan ?? null, oppBan: d?.oppBan ?? null, myPick: d?.myPick ?? null, oppPick: d?.oppPick ?? null,
      recommendedBan: recB, recommendedPick: recP,
      followedRecommendation: (recB ? d?.myBan === recB : true) && (recP ? d?.myPick === recP : true),
      result: 'win', myHealth: null, oppHealth: null, notes: '',
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id]);
  const [f, setF] = useState<Form>(initial);
  const [seen, setSeen] = useState<unknown>(null);
  if (seen !== initial) { setSeen(initial); setF(initial); }
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  const setRoster = (key: 'myRoster' | 'oppRoster', i: number, h: HeroId | null) => setF((p) => { const a = [...p[key]]; if (h) a[i] = h; else a.splice(i, 1); return { ...p, [key]: a }; });

  const save = () => {
    if (f.myRoster.length !== 3 || f.oppRoster.length !== 3) { notify('Fill in all six rosters heroes'); return; }
    const t = tournaments.find((x) => x.id === f.tournamentId);
    const payload = { ...f, tournamentName: t ? t.name : f.tournamentName };
    if (editing) updateMatch(editing.id, payload); else addMatch(payload);
    notify(editing ? 'Match updated' : 'Match saved');
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} label="Record match">
      <h2 className="hl">{editing ? 'Edit match' : 'Record result'}</h2>
      <div className="seg3" style={{ padding: 0 }}>
        {(['win', 'loss', 'draw'] as Result[]).map((r) => (
          <button key={r} className={f.result === r ? 'on' : ''} style={f.result === r ? undefined : undefined} onClick={() => set('result', r)}>{r}</button>
        ))}
      </div>
      <div className="fgrid">
        <div><label htmlFor="rt">Tournament</label><input id="rt" value={f.tournamentName} onChange={(e) => set('tournamentName', e.target.value)} placeholder="Optional" disabled={!!f.tournamentId} /></div>
        <div><label htmlFor="rd">Date</label><input id="rd" type="date" value={f.date} onChange={(e) => set('date', e.target.value)} /></div>
        <div><label htmlFor="rr">Round</label><input id="rr" type="number" inputMode="numeric" value={f.round ?? ''} onChange={(e) => set('round', e.target.value === '' ? null : Number(e.target.value))} /></div>
        <div><label htmlFor="ro">Opponent</label><input id="ro" value={f.opponentName} onChange={(e) => set('opponentName', e.target.value)} placeholder="Nickname (optional)" /></div>
        <div><label htmlFor="rmh">My health left</label><input id="rmh" type="number" inputMode="numeric" value={f.myHealth ?? ''} onChange={(e) => set('myHealth', e.target.value === '' ? null : Number(e.target.value))} /></div>
        <div><label htmlFor="roh">Opponent health left</label><input id="roh" type="number" inputMode="numeric" value={f.oppHealth ?? ''} onChange={(e) => set('oppHealth', e.target.value === '' ? null : Number(e.target.value))} /></div>
      </div>
      <label>My three heroes</label>
      <div className="heropick">{[0, 1, 2].map((i) => <HeroField key={i} label={`Hero ${i + 1}`} value={f.myRoster[i] ?? null} exclude={f.myRoster} onChange={(h) => setRoster('myRoster', i, h)} />)}</div>
      <label>Opponent's three heroes</label>
      <div className="heropick">{[0, 1, 2].map((i) => <HeroField key={i} label={`Hero ${i + 1}`} value={f.oppRoster[i] ?? null} exclude={f.oppRoster} onChange={(h) => setRoster('oppRoster', i, h)} />)}</div>
      <div className="fgrid">
        <div><label>My ban</label><HeroField label="My ban" value={f.myBan} onChange={(h) => set('myBan', h)} /></div>
        <div><label>Opponent's ban</label><HeroField label="Their ban" value={f.oppBan} onChange={(h) => set('oppBan', h)} /></div>
        <div><label>My pick</label><HeroField label="My pick" value={f.myPick} onChange={(h) => set('myPick', h)} /></div>
        <div><label>Opponent's pick</label><HeroField label="Their pick" value={f.oppPick} onChange={(h) => set('oppPick', h)} /></div>
      </div>
      <label className="switch"><span className="t">I followed the recommendation</span><input type="checkbox" checked={f.followedRecommendation} onChange={(e) => set('followedRecommendation', e.target.checked)} /></label>
      {(f.recommendedBan || f.recommendedPick) && <p className="hint">Recommended: ban {f.recommendedBan ? heroName(f.recommendedBan) : '-'}, pick {f.recommendedPick ? heroName(f.recommendedPick) : '-'}.</p>}
      <label htmlFor="rn">Notes</label>
      <textarea id="rn" value={f.notes} onChange={(e) => set('notes', e.target.value)} placeholder="What happened?" />
      <button className="btn gold block mt2" onClick={save}>Save match</button>
    </Sheet>
  );
}

const pct = (t: Tally) => (t.games ? `${Math.round(t.rate * 100)}%` : '-');
const wl = (t: Tally) => `${t.wins}-${t.losses}${t.draws ? `-${t.draws}` : ''}`;

function MatchRow({ m, onOpen }: { m: MatchRecord; onOpen: () => void }) {
  return (
    <button className="item recent" onClick={onOpen} style={{ width: '100%' }}>
      <span className="rpair">
        {m.myPick ? <Face id={m.myPick} size="s" /> : <span className="av s" />}
        <span className="rvs">vs</span>
        {m.oppPick ? <Face id={m.oppPick} size="s" /> : <span className="av s" />}
      </span>
      <span className="rmeta">
        <span className={`chip ${m.result === 'win' ? 'w' : m.result === 'loss' ? 'l' : 'n'}`}>{m.result}</span>
        <span className="tiny muted">{m.date}{m.round ? ` · R${m.round}` : ''}{m.tournamentName ? ` · ${m.tournamentName}` : ''}</span>
      </span>
    </button>
  );
}

function Stats() {
  const matches = useApp((s) => s.matches);
  const s = useMemo(() => personalStats(matches), [matches]);
  if (!matches.length) return <div className="empty">No matches yet. Personal statistics appear after you record your first result.</div>;
  const names = (rows: Array<[HeroId, number]>) => (rows.length ? rows.map(([h, n]) => `${heroName(h)} (${n})`).join(', ') : '-');
  return (
    <>
      <div className="statgrid">
        <div className="stat"><b>{s.total.games}</b><span>Matches</span></div>
        <div className="stat"><b>{pct(s.total)}</b><span>Win rate</span></div>
        <div className="stat"><b>{wl(s.total)}</b><span>W-L{s.total.draws ? '-D' : ''}</span></div>
      </div>
      <div className="card"><div className="eyebrow">Following the app</div>
        <div className="kvs mt">
          <div className="kv"><span>Followed recommendation</span><b>{wl(s.followed)} · {pct(s.followed)} ({s.followed.games})</b></div>
          <div className="kv"><span>Ignored it</span><b>{wl(s.ignored)} · {pct(s.ignored)} ({s.ignored.games})</b></div>
        </div>
        <p className="hint mt">Small samples say little. These numbers never change the built-in matchup ratings.</p>
      </div>
      <div className="card"><div className="eyebrow">Win rate per hero (as my pick)</div>
        <div className="list mt" style={{ boxShadow: 'none', background: 'none' }}>
          {s.perHero.map(([h, t]) => <div className="item" key={h}><Face id={h} size="s" /><span className="name">{heroName(h)}</span><span className="tiny muted">{wl(t)}</span><b>{pct(t)}</b></div>)}
          {!s.perHero.length && <div className="empty">No picks recorded.</div>}
        </div>
      </div>
      <div className="card"><div className="eyebrow">Win rate against each opposing hero</div>
        <div className="list mt" style={{ boxShadow: 'none', background: 'none' }}>
          {s.vsOpponent.map(([h, t]) => <div className="item" key={h}><Face id={h} size="s" /><span className="name">{heroName(h)}</span><span className="tiny muted">{wl(t)}</span><b>{pct(t)}</b></div>)}
        </div>
      </div>
      <div className="card"><div className="eyebrow">Habits</div>
        <div className="kvs mt">
          <div className="kv"><span>You ban most</span><b style={{ textAlign: 'right' }}>{names(s.mostBannedByMe)}</b></div>
          <div className="kv"><span>Banned against you most</span><b style={{ textAlign: 'right' }}>{names(s.mostBannedAgainstMe)}</b></div>
          <div className="kv"><span>You pick most</span><b style={{ textAlign: 'right' }}>{names(s.mostSelected)}</b></div>
          <div className="kv"><span>Most encountered</span><b style={{ textAlign: 'right' }}>{names(s.mostEncountered)}</b></div>
          <div className="kv"><span>Most successful roster</span><b style={{ textAlign: 'right' }}>{s.bestRoster ? `${s.bestRoster.heroIds.map(heroName).join(' / ')} · ${pct(s.bestRoster.tally)}` : 'needs 2+ games'}</b></div>
        </div>
      </div>
      <div className="card"><div className="eyebrow">Hardest personal matchups</div>
        <div className="list mt" style={{ boxShadow: 'none', background: 'none' }}>
          {s.hardest.map(([h, t]) => <div className="item" key={h}><Face id={h} size="s" /><span className="name">{heroName(h)}</span><span className="tiny muted">{wl(t)}</span><b>{pct(t)}</b></div>)}
          {!s.hardest.length && <div className="empty">Needs at least two games against the same hero.</div>}
        </div>
      </div>
    </>
  );
}

function Events() {
  const tournaments = useApp((s) => s.tournaments);
  const activeId = useApp((s) => s.activeTournamentId);
  const matches = useApp((s) => s.matches);
  const roster = useApp((s) => s.rosters.find((r) => r.id === s.activeRosterId) ?? s.rosters[0]);
  const create = useApp((s) => s.createTournament);
  const end = useApp((s) => s.endTournament);
  const del = useApp((s) => s.deleteTournament);
  const setActive = useApp((s) => s.setActiveTournament);
  const startDraft = useApp((s) => s.startDraft);
  const [name, setName] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const hasActive = tournaments.some((t) => t.id === activeId && !t.ended);

  return (
    <>
      <div className="card">
        <div className="eyebrow">New tournament</div>
        <p className="hint">Locks your current roster ({roster.heroIds.map(heroName).join(', ')}) for the event and numbers the rounds for you.</p>
        <div className="row mt"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tournament name" aria-label="Tournament name" />
          <button className="btn gold sm" disabled={hasActive} onClick={() => { create(name, roster.heroIds); setName(''); }}>Start</button></div>
        {hasActive && <p className="hint mt">Finish the active tournament first.</p>}
      </div>
      {tournaments.map((t) => {
        const ms = matches.filter((m) => m.tournamentId === t.id).sort((a, b) => (a.round ?? 0) - (b.round ?? 0));
        const tl = personalStats(ms).total;
        const active = t.id === activeId && !t.ended;
        return (
          <div className="card" key={t.id}>
            <div className="spread"><div><div className="hl" style={{ fontSize: 22 }}>{t.name}</div><div className="hint">{t.createdAt.slice(0, 10)} · {t.ended ? 'finished' : 'in progress'}</div></div>
              <div className="bignum">{wl(tl)}<small>W-L{tl.draws ? '-D' : ''}</small></div></div>
            <div className="row mt">{t.heroIds.map((h) => <Face key={h} id={h} size="m" />)}</div>
            <div className="rowbtns mt">
              {active && <button className="btn gold sm" onClick={() => { startDraft(); goTab('draft'); }}>Next round</button>}
              <button className="btn sm" onClick={() => setOpenId(openId === t.id ? null : t.id)}>{openId === t.id ? 'Hide' : 'Review'}</button>
              <button className="btn sm" onClick={() => download(`${t.name.replace(/[^\w-]+/g, '_')}.csv`, matchesToCsv(ms), 'text/csv')}>CSV</button>
              <button className="btn sm" onClick={() => download(`${t.name.replace(/[^\w-]+/g, '_')}.json`, JSON.stringify({ tournament: t, matches: ms }, null, 2))}>JSON</button>
              {active ? <button className="btn danger sm" onClick={() => end(t.id)}>Finish</button> : !t.ended ? <button className="btn sm" onClick={() => setActive(t.id)}>Resume</button> : null}
              <button className="btn danger sm" onClick={() => { if (confirm(`Delete "${t.name}"? Its matches stay in your history.`)) del(t.id); }}>Delete</button>
            </div>
            {openId === t.id && (
              <div className="mt">
                {ms.map((m) => (
                  <div key={m.id} className="item" style={{ flexWrap: 'wrap' }}>
                    <b>R{m.round ?? '?'}</b><span className={`chip ${m.result === 'win' ? 'w' : m.result === 'loss' ? 'l' : 'n'}`}>{m.result}</span>
                    <span className="grow" />
                    <span className="row" style={{ gap: 4 }}>{m.oppRoster.map((h) => <Face key={h} id={h} size="xs" />)}</span>
                  </div>
                ))}
                {!ms.length && <div className="empty">No rounds recorded yet.</div>}
              </div>
            )}
          </div>
        );
      })}
      {!tournaments.length && <div className="empty">No tournaments yet.</div>}
    </>
  );
}

export function HistoryScreen() {
  const matches = useApp((s) => s.matches);
  const del = useApp((s) => s.deleteMatch);
  const [tab, setTab] = useState<'matches' | 'stats' | 'events'>('matches');
  const [rec, setRec] = useState(false);
  const [open, setOpen] = useState<MatchRecord | null>(null);
  const [edit, setEdit] = useState<MatchRecord | null>(null);
  return (
    <section className="screen on pad">
      <Seg value={tab} onChange={setTab} options={[['matches', 'Matches'], ['stats', 'Stats'], ['events', 'Events']]} />
      <div className="mt">
        {tab === 'matches' && (
          <>
            <div className="rowbtns mb">
              <button className="btn gold grow" onClick={() => setRec(true)}>Add a match</button>
              <button className="btn" disabled={!matches.length} onClick={() => download('dice-throne-matchup-history.csv', matchesToCsv(matches), 'text/csv')}>Export CSV</button>
            </div>
            <div className="list">
              {matches.map((m) => <MatchRow key={m.id} m={m} onOpen={() => setOpen(m)} />)}
              {!matches.length && <div className="empty">No matches recorded yet. Finish a draft and tap Record result, or add one by hand.</div>}
            </div>
          </>
        )}
        {tab === 'stats' && <Stats />}
        {tab === 'events' && <Events />}
      </div>
      <RecordSheet open={rec} onClose={() => setRec(false)} />
      <RecordSheet open={!!edit} editing={edit} onClose={() => setEdit(null)} />
      <Sheet open={!!open} onClose={() => setOpen(null)} label="Match">
        {open && (
          <>
            <h2 className="hl">{open.result.toUpperCase()} · {open.date}</h2>
            <div className="vsline"><div className="center">{open.myPick && <Face id={open.myPick} size="l" />}<div className="hint">{open.myPick ? heroName(open.myPick) : '-'}</div></div><div className="vsx">VS</div><div className="center">{open.oppPick && <Face id={open.oppPick} size="l" />}<div className="hint">{open.oppPick ? heroName(open.oppPick) : '-'}</div></div></div>
            <div className="kvs card">
              <div className="kv"><span>My roster</span><b>{open.myRoster.map(heroName).join(', ')}</b></div>
              <div className="kv"><span>Their roster</span><b>{open.oppRoster.map(heroName).join(', ')}</b></div>
              <div className="kv"><span>My ban / their ban</span><b>{open.myBan ? heroName(open.myBan) : '-'} / {open.oppBan ? heroName(open.oppBan) : '-'}</b></div>
              <div className="kv"><span>Recommended</span><b>ban {open.recommendedBan ? heroName(open.recommendedBan) : '-'}, pick {open.recommendedPick ? heroName(open.recommendedPick) : '-'}</b></div>
              <div className="kv"><span>Followed it</span><b>{open.followedRecommendation ? 'yes' : 'no'}</b></div>
              <div className="kv"><span>Health left</span><b>{open.myHealth ?? '-'} / {open.oppHealth ?? '-'}</b></div>
              {open.opponentName && <div className="kv"><span>Opponent</span><b>{open.opponentName}</b></div>}
              {open.notes && <p>{open.notes}</p>}
            </div>
            <div className="btnrow"><button className="btn" onClick={() => { setEdit(open); setOpen(null); }}>Edit</button>
              <button className="btn danger" onClick={() => { if (confirm('Delete this match?')) { del(open.id); setOpen(null); } }}>Delete</button></div>
          </>
        )}
      </Sheet>
    </section>
  );
}
