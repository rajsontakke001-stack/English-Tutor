import { useState, useRef, useEffect } from 'react';
import {
  recognitionSupported,
  createListener,
  getRecognitionLang,
  speak,
  stopSpeaking,
  insecureContext,
  micErrorMessage,
} from '../lib/speech';
import { listScenarios, getScenario, practiceReply, resetScenario } from '../lib/tutorBrain';
import { callTutor, checkTutorService, sourceLabel } from '../lib/aiEngine';
import { recordTurn } from '../lib/stats';
import SettingsPanel from './SettingsPanel';
import MicOrb, { VoiceWave } from './MicOrb';
import RobotAvatar from './RobotAvatar';
import Icon from './Icon';

export default function AISpeakingPartner({ onTurn }) {
  const [scenario, setScenario] = useState('free');
  const [log, setLog] = useState([]); // {role:'user'|'tutor'|'correction'|'hindi', ...}
  // idle | listening (waiting for you) | hearing (voice detected) | thinking | speaking
  const [status, setStatus] = useState('idle');
  const [muted, setMuted] = useState(false);
  const [micSupported, setMicSupported] = useState(true);
  const [typed, setTyped] = useState('');
  const [liveText, setLiveText] = useState('');
  const [quiet, setQuiet] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // 'checking' | 'ready' (free AI backend reachable) | 'offline' (practice mode only)
  const [backend, setBackend] = useState('checking');
  const [lastSource, setLastSource] = useState('');

  const levelRef = useRef(0); // live mic loudness 0..1, drives the animations
  const listenerRef = useRef(null);
  const logEndRef = useRef(null);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const logRef = useRef(log);
  logRef.current = log;
  // Always points at the freshest handleUserText so the mic callback never uses
  // a stale scenario / engine / key.
  const handleUserTextRef = useRef(() => {});

  useEffect(() => {
    let alive = true;
    checkTutorService().then((r) => { if (alive) setBackend((b) => (b === 'offline' ? b : r === 'ready' ? 'ready' : 'offline')); });
    setMicSupported(recognitionSupported());
    beginScenario('free', true);
    return () => {
      alive = false;
      if (listenerRef.current) listenerRef.current.cancel();
      stopSpeaking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // keep the newest message in view
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [log, status, liveText]);

  const tutorSay = (text) => setLog((l) => [...l, { role: 'tutor', text }]);
  const doneSpeaking = () => setStatus((s) => (s === 'speaking' ? 'idle' : s));

  function beginScenario(key, canSpeak) {
    if (listenerRef.current) { listenerRef.current.cancel(); listenerRef.current = null; }
    resetScenario(key);
    const sc = getScenario(key);
    setLog([{ role: 'tutor', text: sc.opener }]);
    setLiveText('');
    if (canSpeak && !mutedRef.current) {
      setStatus('speaking');
      speak(sc.opener, { onEnd: doneSpeaking });
    } else {
      setStatus('idle');
    }
  }

  function pickScenario(key) {
    setScenario(key);
    beginScenario(key, true);
  }

  async function startListening() {
    if (listenerRef.current) return;
    stopSpeaking();
    setLiveText('');
    setQuiet(false);
    setStatus('listening');

    const listener = createListener({
      lang: getRecognitionLang('conversation'),
      levelRef,
      onState: (s) => setStatus((cur) => (cur === 'listening' || cur === 'hearing' ? s : cur)),
      onInterim: setLiveText,
      onQuiet: () => setQuiet(true),
      onFinal: (text) => {
        listenerRef.current = null;
        setLiveText('');
        setQuiet(false);
        setStatus('idle');
        if (text) handleUserTextRef.current(text);
      },
      onError: (code) => {
        listenerRef.current = null;
        setLiveText('');
        setQuiet(false);
        setStatus('idle');
        tutorSay(micErrorMessage(code));
      },
    });
    listenerRef.current = listener;
    await listener.start(); // errors are reported through onError
  }

  function stopListening() {
    if (listenerRef.current) listenerRef.current.stop();
  }

  function toggleMic() {
    if (status === 'listening' || status === 'hearing') stopListening();
    else if (status !== 'thinking') startListening();
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    if (next) {
      stopSpeaking();
      doneSpeaking();
    }
  }

  function skipSpeaking() {
    stopSpeaking();
    doneSpeaking();
  }

  function buildHistory() {
    return logRef.current
      .filter((m) => m.role === 'user' || m.role === 'tutor')
      .slice(-8)
      .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text }));
  }

  async function handleUserText(rawText) {
    const clean = rawText.trim();
    if (!clean) return;
    setLog((l) => [...l, { role: 'user', text: clean }]);
    setStatus('thinking');

    try {
      let result;
      try {
        result = await callTutor({ text: clean, history: buildHistory(), scenario });
        setBackend('ready');
        setLastSource(result.source);
      } catch (err) {
        // No backend at all (plain static hosting, server stopped, offline): keep practising offline.
        if (err.code === 'rate-limited' || err.code === 'too-long') throw err;
        setBackend('offline');
        setLastSource('');
        result = practiceReply(scenario, clean);
      }

      setLog((l) => {
        const next = [...l];
        if (result.hasError) {
          next.push({ role: 'correction', original: result.original, corrected: result.corrected, explanation: result.explanation });
        }
        if (result.note) next.push({ role: 'hindi', label: result.note.label, text: result.note.text, translit: result.note.translit });
        else if (result.hindi) next.push({ role: 'hindi', label: 'हिंदी', text: result.hindi });
        next.push({ role: 'tutor', text: result.reply });
        return next;
      });
      recordTurn();
      onTurn?.();

      if (!mutedRef.current) {
        setStatus('speaking');
        speak(result.reply, { onEnd: doneSpeaking });
      } else {
        setStatus('idle');
      }
    } catch (err) {
      tutorSay(err.message);
      setStatus('idle');
    }
  }

  handleUserTextRef.current = handleUserText;

  function submitTyped(e) {
    e.preventDefault();
    if (!typed.trim()) return;
    handleUserText(typed);
    setTyped('');
  }

  const connected = backend === 'ready';
  const micState = status === 'listening' || status === 'hearing' ? status : 'idle';
  const waveState = status === 'listening' || status === 'hearing' || status === 'speaking' ? status : 'idle';
  const label = {
    idle: 'Tap the mic and speak',
    listening: 'Listening… start speaking',
    hearing: 'I can hear you 👂',
    thinking: 'Thinking…',
    speaking: 'Tutor is speaking — tap the mic to interrupt',
  }[status];

  return (
    <div className="mode talk-mode">
      <div className="partner-robot">
        <RobotAvatar size={104} state={status} label={connected ? 'AI tutor' : 'Practice tutor'} />
      </div>

      <div className="partner-top">
        <div className="mode-badge" title={connected && lastSource ? `Last answer: ${sourceLabel(lastSource)}` : undefined}>
          {connected
            ? <><Icon name="sparkle" size={16} /> Free AI tutor{lastSource ? ` · ${sourceLabel(lastSource)}` : ''}</>
            : backend === 'checking'
              ? <><Icon name="activity" size={16} /> Connecting…</>
              : <><Icon name="puzzle" size={16} /> Practice Mode (backend offline)</>}
        </div>
        <button className="icon-btn" onClick={() => setSettingsOpen(true)} aria-label="AI settings" title="AI settings"><Icon name="sliders" size={18} /></button>
      </div>

      <div className="chips">
        {listScenarios().map((s) => (
          <button key={s.key} className={'chip' + (scenario === s.key ? ' active' : '')} onClick={() => pickScenario(s.key)}>
            {s.label}
          </button>
        ))}
      </div>

      {insecureContext() && (
        <div className="banner">
          <Icon name="alert" size={18} /> The microphone is blocked on this address (http:// over the network). Use{' '}
          <code>localhost</code>, or run <code>npm run dev:https</code> and open the https:// link.
        </div>
      )}
      {!micSupported && (
        <div className="banner">
          Voice input isn't supported in this browser (common on iPhone Safari) — type your
          reply below instead. The tutor can still talk back out loud.
        </div>
      )}

      <div className="log">
        {log.map((m, i) => {
          if (m.role === 'correction') {
            return (
              <div key={i} className="pen-note">
                <div className="heading">Correction</div>
                <div className="corr-row">
                  <span className="was">{m.original}</span> → <span className="now">{m.corrected}</span>
                  <span className="why">{m.explanation}</span>
                </div>
              </div>
            );
          }
          if (m.role === 'hindi') {
            return <div key={i} className="hindi-note"><strong>{m.label || 'हिंदी'}:</strong> {m.text}{m.translit ? ` (${m.translit})` : ''}</div>;
          }
          return (
            <div key={i} className={'msg ' + m.role}>
              <div className="who">{m.role === 'user' ? 'You' : 'Tutor'}</div>
              <div className="bubble">{m.text}</div>
            </div>
          );
        })}

        {(status === 'listening' || status === 'hearing') && liveText && (
          <div className="msg user live">
            <div className="who">You (live)</div>
            <div className="bubble">{liveText}<span className="caret" /></div>
          </div>
        )}

        {status === 'thinking' && (
          <div className="status-row">
            <span className="dots"><span></span><span></span><span></span></span> Tutor is thinking…
          </div>
        )}
        {status === 'speaking' && (
          <div className="status-row">
            <span className="eq"><i /><i /><i /><i /></span> Tutor is speaking…
            <button className="skip-btn" onClick={skipSpeaking}>Skip</button>
          </div>
        )}
        <div ref={logEndRef} />
      </div>

      <div className="controls">
        <VoiceWave levelRef={levelRef} state={waveState} />

        {micSupported && (
          <>
            <MicOrb state={micState} levelRef={levelRef} onClick={toggleMic} disabled={status === 'thinking'} />
            <span className={'mic-label ' + status}>{label}</span>
            {quiet && (
              <div className="quiet-note">
                <Icon name="activity" size={16} /> The mic looks silent. Check that the right input device is selected in your
                browser/system, the mic isn't muted, and your volume is up — the bars should
                jump when you talk.
              </div>
            )}
            <span className="or-divider">or type instead</span>
          </>
        )}

        <form className="type-row" onSubmit={submitTyped}>
          <input type="text" placeholder="Type your reply…" value={typed} onChange={(e) => setTyped(e.target.value)} />
          <button type="submit" disabled={!typed.trim()}><Icon name="send" size={17} /> Send</button>
        </form>

        <button className="mute-btn" onClick={toggleMute}>
          {muted ? <><Icon name="volume-off" size={18} /> Tutor muted — tap to unmute</> : <><Icon name="volume" size={18} /> Tutor voice on — tap to mute</>}
        </button>
      </div>

      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
