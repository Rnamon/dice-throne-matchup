import { useEffect } from 'react';
import { useApp } from '../store/store';
import { useTab, goTab, type Tab } from './nav';
import { DraftScreen } from './Draft';
import { HeroesScreen } from './Heroes';
import { MatchupsScreen, PrintSheet } from './Matchups';
import { HistoryScreen } from './History';
import { SettingsScreen } from './Settings';

const Icon = ({ d }: { d: string }) => (
  <svg className="pip" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: 'draft', label: 'Draft', icon: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01' },
  { id: 'heroes', label: 'Heroes', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1' },
  { id: 'matchups', label: 'Matchups', icon: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z' },
  { id: 'history', label: 'History', icon: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2' },
  { id: 'settings', label: 'Settings', icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z' },
];

export function App() {
  const ready = useApp((s) => s.ready);
  const hydrate = useApp((s) => s.hydrate);
  const flush = useApp((s) => s.flush);
  const toast = useApp((s) => s.toast);
  const mode = useApp((s) => s.prefs.mode);
  const tab = useTab();

  useEffect(() => { void hydrate(); }, [hydrate]);
  // a locked screen, a minimised browser or a closing tab must never lose the draft
  useEffect(() => {
    const save = () => { void flush(); };
    const vis = () => { if (document.visibilityState === 'hidden') save(); };
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('pagehide', save);
    return () => { document.removeEventListener('visibilitychange', vis); window.removeEventListener('pagehide', save); };
  }, [flush]);

  if (!ready) return <div className="center" style={{ padding: 60 }}><div className="hl gold" style={{ fontSize: 28 }}>DICE THRONE MATCHUP</div><p className="hint">Loading...</p></div>;

  return (
    <>
      <div className="ground" />
      <div className="grit" />
      <header className="topbar">
        <h1>DICE THRONE <em>MATCHUP</em></h1>
        <div className="sub"><small>{mode.toUpperCase()}</small></div>
      </header>
      <main>
        {tab === 'draft' && <DraftScreen />}
        {tab === 'heroes' && <HeroesScreen />}
        {tab === 'matchups' && <MatchupsScreen />}
        {tab === 'history' && <HistoryScreen />}
        {tab === 'settings' && <SettingsScreen />}
      </main>
      <nav className="tabs" aria-label="Main">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => goTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}>
            <span className="disc"><Icon d={t.icon} /></span>{t.label}
          </button>
        ))}
      </nav>
      <div className={`toast${toast ? ' on' : ''}`} role="status" aria-live="polite">{toast}</div>
      <PrintSheet />
    </>
  );
}
