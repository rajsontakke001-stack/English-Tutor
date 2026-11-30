import { useState, useEffect, useRef, useMemo } from 'react';
import {
  ACCENTS,
  getAccent,
  setAccent,
  setVoiceChoice,
  setVoiceMode,
  useVoicePrefs,
  useVoices,
  voicesForAccent,
  accentAvailable,
  resolveVoice,
  testSentence,
  synthesisSupported,
} from '../lib/voices';
import { useServerVoiceStatus, dismissServerError, checkServerVoice } from '../lib/serverTts';
import { speak, stopSpeaking, recognitionSupported } from '../lib/speech';
import VoiceStatus from './VoiceStatus';
import Icon from './Icon';

const AUTO = '__auto__';
const MODE_TEXT = {
  auto: { label: 'Auto', hint: 'A voice on this device if it matches the accent, otherwise the free natural server voice.' },
  natural: { label: 'Natural', hint: 'Always the free server voice: the same real accent on every phone and laptop. Needs internet.' },
  device: { label: 'This device', hint: 'Only voices installed on this device. Works offline, but some accents fall back to the closest one.' },
};

// The accent + voice picker. Used inside the tutor settings panel and in the
// stand-alone Voice modal opened from the toolbar (so every practice mode can reach it).
export default function VoiceSettings() {
  const prefs = useVoicePrefs();
  const voices = useVoices();
  const sv = useServerVoiceStatus();
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState('');
  const [service, setService] = useState('checking'); // checking | configured | unreachable
  const watchdog = useRef(null);
  const firstRun = useRef(true);

  const accent = getAccent(prefs.accent);
  const resolved = useMemo(() => resolveVoice(prefs, voices), [prefs, voices]);
  const usingServer = !!resolved.server;
  const matched = useMemo(() => voicesForAccent(accent, voices), [accent, voices]);
  const others = useMemo(
    () => voices.filter((v) => !matched.includes(v) && /^en/i.test(String(v.lang).replace(/_/g, '-'))),
    [voices, matched],
  );

  const clearWatchdog = () => { if (watchdog.current) { clearTimeout(watchdog.current); watchdog.current = null; } };

  useEffect(() => () => { clearWatchdog(); stopSpeaking(); dismissServerError(); }, []);

  // changing accent/voice/engine while a test is playing: stop it so the next test uses the NEW voice
  useEffect(() => {
    stopSpeaking();
    clearWatchdog();
    setTesting(false);
    setTestMsg('');
    if (firstRun.current) firstRun.current = false;
    else dismissServerError();
  }, [prefs.accent, prefs.voiceURI, prefs.voiceMode]);

  // Is the backend (and so the free server voice) there? Does not synthesise anything.
  useEffect(() => {
    if (!usingServer) return undefined;
    let alive = true;
    setService('checking');
    checkServerVoice().then((r) => { if (alive) setService(r); });
    return () => { alive = false; };
  }, [usingServer]);

  function onAccent(e) {
    setTestMsg('');
    setAccent(e.target.value);
  }

  function onVoice(e) {
    setTestMsg('');
    const val = e.target.value;
    if (val === AUTO) { setVoiceChoice(null); return; }
    setVoiceChoice(voices.find((v) => v.voiceURI === val) || null);
  }

  const serverBusy = usingServer && (sv.phase === 'loading' || sv.phase === 'playing');
  const busy = usingServer ? serverBusy : testing;

  function testVoice() {
    if (busy) {
      stopSpeaking();
      clearWatchdog();
      setTesting(false);
      return;
    }
    setTestMsg('');
    if (usingServer) {
      // Errors are shown by <VoiceStatus inline /> with a Retry button.
      speak(testSentence(accent, resolved), { rate: 1 });
      return;
    }
    if (!synthesisSupported()) {
      setTestMsg("This browser can't speak aloud, so there's nothing to test. Try Chrome, Edge or Safari.");
      return;
    }
    setTesting(true);
    // Some devices accept the request but never produce sound (no TTS engine installed).
    watchdog.current = setTimeout(() => {
      setTestMsg("Nothing started playing. Check your device volume and that a text-to-speech voice is installed, then try again.");
      stopSpeaking();
      setTesting(false);
    }, 4000);
    speak(testSentence(accent, resolved), {
      onStart: () => clearWatchdog(),
      onEnd: () => { clearWatchdog(); setTesting(false); },
      onError: (code) => {
        clearWatchdog();
        setTestMsg(
          code === 'not-allowed'
            ? 'The browser blocked audio. Tap the page once and press Test Voice again.'
            : code === 'unsupported'
            ? "This browser can't speak aloud."
            : `The voice couldn't play (${code}). Try a different voice from the list.`,
        );
      },
    });
  }

  const statusIcon = { exact: '✅', chosen: '✅', fallback: '⚠️', none: 'ℹ️', unsupported: '❌', cloud: '☁️' }[resolved.status];
  const recEnglish = accent.recLang;
  const recConv = accent.convLang;
  const testLabel = busy
    ? (usingServer && sv.phase === 'loading' ? '⏳ Loading… (tap to stop)' : '⏹ Stop')
    : '▶ Test Voice';
  const mode = prefs.voiceMode || 'auto';

  return (
    <div className="engine-option voice-card" onClick={(e) => e.stopPropagation()}>
      <div className="engine-title">🔊 Voice &amp; accent <span className="tag">free · saved on this device</span></div>
      <p>
        Pick how the tutor sounds. With <strong>Auto</strong> every accent works on every device:
        if your device has no matching voice, the free natural server voice is used.
      </p>

      <label className="field-label" htmlFor="cv-accent">Accent / language</label>
      <select id="cv-accent" value={accent.key} onChange={onAccent}>
        {ACCENTS.map((a) => {
          const ok = !synthesisSupported() || !voices.length || accentAvailable(a, voices);
          return (
            <option key={a.key} value={a.key}>
              {a.flag} {a.label}{ok ? '' : ' — natural server voice'}
            </option>
          );
        })}
      </select>

      <span className="field-label" id="cv-mode-label">Voice engine</span>
      <div className="seg" role="radiogroup" aria-labelledby="cv-mode-label">
        {['auto', 'natural', 'device'].map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            className={mode === m ? 'on' : ''}
            onClick={() => { setTestMsg(''); setVoiceMode(m); }}
          >
            {MODE_TEXT[m].label}
          </button>
        ))}
      </div>
      <p className="voice-note">{MODE_TEXT[mode].hint}</p>

      {!usingServer && (
        <>
          <label className="field-label" htmlFor="cv-voice">Device voice</label>
          <select
            id="cv-voice"
            value={resolved.status === 'chosen' && resolved.voice ? resolved.voice.voiceURI : AUTO}
            onChange={onVoice}
            disabled={!voices.length}
          >
            <option value={AUTO}>Automatic (best match)</option>
            {matched.length > 0 && (
              <optgroup label={`${accent.label} voices`}>
                {matched.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>
                ))}
              </optgroup>
            )}
            {others.length > 0 && (
              <optgroup label="Other English voices on this device">
                {others.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>
                ))}
              </optgroup>
            )}
          </select>
        </>
      )}

      <div className={'voice-status ' + resolved.status} role="status" aria-live="polite">
        {statusIcon} {resolved.message}
        {!usingServer && !voices.length && synthesisSupported() && ' Voices can take a moment to load — this list updates by itself.'}
      </div>

      {usingServer && (
        <div className={'voice-status ' + (service === 'configured' ? 'exact' : service === 'checking' ? 'none' : 'fallback')}>
          {service === 'checking' && '⏳ Checking the backend…'}
          {service === 'configured' && '✅ The backend is running and the free voice service is ready. Press Test Voice to hear it.'}
          {service === 'unreachable' && '⚠️ The backend (/api/tts) could not be reached. Run the app with npm run dev or npm start — or choose "This device".'}
        </div>
      )}

      <div className="settings-actions" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="btn solid" onClick={testVoice} disabled={!usingServer && !synthesisSupported()}>
          {testLabel}
        </button>
      </div>
      {usingServer && <VoiceStatus inline />}
      {testMsg && <div className="voice-status none" role="alert">{testMsg}</div>}

      <p className="voice-note">
        🎙️ <strong>Microphone:</strong>{' '}
        {recognitionSupported()
          ? accent.regional
            ? `practice modes listen for English (${recEnglish}) so your scores stay accurate; Speak freely listens in ${recConv}.`
            : `listens for ${recEnglish}. Recognition support depends on your browser; Chrome and Edge work best.`
          : "speech recognition isn't supported in this browser (common on Firefox and iPhone Safari), so you can type your answers instead."}
      </p>
      {accent.regional && (
        <p className="voice-note">
          ℹ️ {accent.label} voices read the tutor's text in that language. For English pronunciation
          practice, an English accent usually sounds more natural.
        </p>
      )}
    </div>
  );
}

export function VoiceModal({ onClose }) {
  return (
    <div className="settings-overlay" onClick={onClose}>
      <div className="settings-panel" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2>Voice settings</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>
        <VoiceSettings />
      </div>
    </div>
  );
}
