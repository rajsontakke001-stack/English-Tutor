import { useState, useEffect, useCallback } from 'react';
import AISpeakingPartner from './components/AISpeakingPartner';
import ReadMode from './components/ReadMode';
import WordPractice from './components/WordPractice';
import TongueTwisters from './components/TongueTwisters';
import WeakWords from './components/WeakWords';
import SprintMode from './components/SprintMode';
import RecordCompare from './components/RecordCompare';
import WordLearning from './components/WordLearning';
import Translator from './components/Translator';
import MicCheck from './components/MicCheck';
import { VoiceModal } from './components/VoiceSettings';
import VoiceStatus from './components/VoiceStatus';
import Dashboard from './components/Dashboard';
import ModePicker from './components/ModePicker';
import Icon from './components/Icon';
import { useVoicePrefs, getAccent } from './lib/voices';
import { loadTheme, saveTheme } from './lib/theme';
import { loadDash, saveDash } from './lib/dashPrefs';
import { MODES, MODE_KEYS, getMode } from './lib/modes';
import { touchSession, getStats } from './lib/stats';

export default function App() {
  // 'home' (dashboard of cards) or the key of the practice mode that is open
  const [view, setView] = useState('home');
  const [checkOpen, setCheckOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Voice accent selection (saved in localStorage by lib/voices.js)
  const voicePrefs = useVoicePrefs();
  const voiceAccent = getAccent(voicePrefs.accent);
  const [theme, setTheme] = useState(loadTheme);
  // Which cards are shown / pinned on the home screen
  const [dash, setDash] = useState(loadDash);
  // Daily practice streak, remembered locally
  const [stats, setStats] = useState(() => getStats());

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'day' ? '#8fc2f6' : '#0d1b45');
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    setStats(touchSession());
  }, []);

  // The browser / phone Back button returns from a mode to the home screen.
  useEffect(() => {
    const onPop = (e) => {
      const k = e.state && e.state.mode;
      setView(MODE_KEYS.includes(k) ? k : 'home');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    // keep the active pill of the mode switcher visible on narrow screens
    const el = document.querySelector('.mode-switch button.active');
    if (el && el.scrollIntoView) el.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [view]);

  const openMode = useCallback((key) => {
    try {
      if (window.history.state && window.history.state.mode) window.history.replaceState({ mode: key }, '');
      else window.history.pushState({ mode: key }, '');
    } catch { /* history unavailable — view state still works */ }
    setView(key);
  }, []);

  const goHome = useCallback(() => {
    if (window.history.state && window.history.state.mode) window.history.back();
    else setView('home');
  }, []);

  function bumpStats() {
    setStats(getStats());
  }

  function updateDash(next) {
    setDash(next);
    saveDash(next);
  }

  function togglePin(key) {
    const pinned = dash.pinned.includes(key) ? dash.pinned.filter((k) => k !== key) : [...dash.pinned, key];
    updateDash({ ...dash, pinned });
  }

  function applyVisible(visibleKeys) {
    // keep the original card order regardless of the order they were ticked in
    const visible = MODES.map((m) => m.key).filter((k) => visibleKeys.includes(k));
    updateDash({ ...dash, visible });
    setPickerOpen(false);
  }

  const mode = view === 'home' ? null : getMode(view);
  const switcher = MODES.filter((m) => dash.visible.includes(m.key) || m.key === view);

  return (
    <div className="app">
      <header className={'topbar' + (mode ? ' in-mode' : '')}>
        <div className="topbar-in">
          {mode ? (
            <div className="crumb">
              <button type="button" className="circle-btn" onClick={goHome} aria-label="Back to all modes" title="Back to all modes">
                <Icon name="arrow-left" size={20} />
              </button>
              <span className="ftile sm" data-accent={mode.accent}><Icon name={mode.icon} size={18} /></span>
              <h1 className="crumb-title"><span className="full">{mode.title}</span><span className="short">{mode.short || mode.title}</span></h1>
            </div>
          ) : (
            <div className="brand">
              <span className="brand-tile"><Icon name="mic" size={20} /></span>
              <span className="brand-name">Chalk &amp; Voice</span>
            </div>
          )}

          <div className="topbar-actions">
            <span className="chip-btn static" title="Days in a row you've practiced">
              <Icon name="flame" size={17} />
              <b>{stats.streak}</b>
              <span className="hide-sm">day{stats.streak === 1 ? '' : 's'}</span>
            </span>
            <button
              type="button"
              className="chip-btn"
              onClick={() => setVoiceOpen(true)}
              aria-label="Voice and accent settings"
              title="Choose the tutor's accent and voice"
            >
              <Icon name="volume" size={17} />
              <span className="hide-sm">{voiceAccent.label}</span>
            </button>
            <button
              type="button"
              className="circle-btn"
              onClick={() => setCheckOpen(true)}
              aria-label="Mic not working? Run mic check"
              title="Mic not working? Run mic check"
            >
              <Icon name="activity" size={19} />
            </button>
            <button
              type="button"
              className="circle-btn"
              onClick={() => setTheme((t) => (t === 'day' ? 'night' : 'day'))}
              aria-label="Toggle light/dark theme"
              title={theme === 'day' ? 'Switch to dark theme' : 'Switch to light theme'}
            >
              <Icon name={theme === 'day' ? 'moon' : 'sun'} size={19} />
            </button>
          </div>
        </div>
      </header>

      <main className={'stage' + (mode ? ' in-mode' : '')}>
        {!mode && (
          <Dashboard
            visible={dash.visible}
            pinned={dash.pinned}
            onOpen={openMode}
            onTogglePin={togglePin}
            onCustomize={() => setPickerOpen(true)}
            onMicCheck={() => setCheckOpen(true)}
          />
        )}

        {mode && (
          <>
            <nav className="mode-switch" aria-label="Practice modes">
              {switcher.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  className={view === m.key ? 'active' : ''}
                  aria-current={view === m.key ? 'page' : undefined}
                  onClick={() => openMode(m.key)}
                >
                  <Icon name={m.icon} size={16} /> {m.short || m.title}
                </button>
              ))}
            </nav>

            <div className="mode-wrap" key={view}>
              {view === 'translate' && <Translator />}
              {view === 'learn' && <WordLearning />}
              {view === 'words' && <WordPractice onPractice={bumpStats} />}
              {view === 'read' && <ReadMode onRead={bumpStats} />}
              {view === 'twisters' && <TongueTwisters onPractice={bumpStats} />}
              {view === 'weak' && <WeakWords onPractice={bumpStats} />}
              {view === 'sprint' && <SprintMode onPractice={bumpStats} />}
              {view === 'record' && <RecordCompare onRecord={bumpStats} />}
              {view === 'talk' && <AISpeakingPartner onTurn={bumpStats} />}
            </div>
          </>
        )}
      </main>

      {checkOpen && <MicCheck onClose={() => setCheckOpen(false)} />}
      {voiceOpen && <VoiceModal onClose={() => setVoiceOpen(false)} />}
      {pickerOpen && <ModePicker visible={dash.visible} onApply={applyVisible} onClose={() => setPickerOpen(false)} />}
      {/* Free natural server voice: loading / speaking / error + retry for every mode */}
      <VoiceStatus />
    </div>
  );
}
