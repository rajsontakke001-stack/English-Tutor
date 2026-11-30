import { useState, useEffect } from 'react';
import VoiceSettings from './VoiceSettings';
import Icon from './Icon';

const NAMES = { ollama: 'Your own AI (Ollama)', custom: 'Your AI endpoint', pollinations: 'Free AI · Pollinations', ovh: 'Free AI · OVHcloud' };

export default function SettingsPanel({ onClose }) {
  const [health, setHealth] = useState(null); // null = checking, false = unreachable

  useEffect(() => {
    let alive = true;
    fetch('/api/health')
      .then((r) => r.json())
      .then((j) => { if (alive) setHealth(j && j.ok ? j : false); })
      .catch(() => { if (alive) setHealth(false); });
    return () => { alive = false; };
  }, []);

  return (
    <div className="settings-overlay" onClick={onClose}>
      <div className="settings-panel" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2>Tutor settings</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>

        <VoiceSettings />

        <div className="engine-option active">
          <div className="engine-title"><Icon name="sparkle" size={18} /> Free AI tutor <span className="tag">no key, no payment</span></div>
          <p>
            Your tutor answers through the app's own backend. It uses free AI models, a real grammar
            checker (LanguageTool) and a free translator — nothing to sign up for or paste in.
            Voice input and the microphone are built into your browser.
          </p>
          <div className="svc-list" aria-live="polite">
            {health === null && <div className="voice-status none">⏳ Checking the backend…</div>}
            {health === false && (
              <div className="voice-status fallback">
                ⚠️ The backend isn't reachable, so the tutor uses offline Practice Mode. Start the app with{' '}
                <code>npm run dev</code> (or <code>npm start</code>) to get the real AI.
              </div>
            )}
            {health && health.llm.map((p) => (
              <div key={p.id} className={'voice-status ' + (p.cooling ? 'fallback' : 'exact')}>
                {p.cooling ? '⏸️' : '✅'} {NAMES[p.id] || p.id} — {p.cooling ? 'resting for a minute after an error' : 'ready'}
              </div>
            ))}
          </div>
          <p className="voice-note">
            Free AI models can be slow or busy at peak times; the tutor then tries the next one, and
            finally falls back to scripted replies (grammar correction keeps working). For fast,
            unlimited answers install <a href="https://ollama.com" target="_blank" rel="noreferrer">Ollama</a> on
            your PC — see <code>FREE_SETUP.md</code>.
          </p>
        </div>
      </div>
    </div>
  );
}
