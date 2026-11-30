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
import { wordAccuracy } from '../lib/text';
import { getWeakWords, recordWordResult, clearWeakWord } from '../lib/stats';
import ScoreRing from './ScoreRing';
import MicOrb, { VoiceWave } from './MicOrb';
import RobotAvatar from './RobotAvatar';
import Icon from './Icon';

export default function WeakWords({ onPractice }) {
  const [words, setWords] = useState(() => getWeakWords());
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState('idle');
  const [liveText, setLiveText] = useState('');
  const [result, setResult] = useState(null);
  const [typed, setTyped] = useState('');
  const [quiet, setQuiet] = useState(false);
  const [error, setError] = useState('');
  const [micSupported] = useState(() => recognitionSupported());
  const [robotMood, setRobotMood] = useState('');
  const levelRef = useRef(0);
  const listenerRef = useRef(null);
  const current = words.length ? words[index % words.length] : null;

  useEffect(() => () => {
    if (listenerRef.current) listenerRef.current.cancel();
    stopSpeaking();
  }, []);

  function refreshList() {
    const w = getWeakWords();
    setWords(w);
    return w;
  }

  function hear(rate) {
    if (!current) return;
    stopSpeaking();
    speak(current.word, { rate });
  }

  function scoreAndSpeak(spoken) {
    if (!current) return;
    const acc = wordAccuracy(current.word, spoken);
    const ok = acc >= 70;
    setResult({ spoken, accuracy: acc, ok });
    setRobotMood(acc >= 85 ? 'happy' : acc < 40 ? 'oops' : '');
    recordWordResult(current.word, ok);
    onPractice?.();
    const feedback = acc >= 85
      ? `Great — you've got "${current.word}" now.`
      : `Keep going — try "${current.word}" again.`;
    speak(feedback);
  }

  async function startListening() {
    if (!current || listenerRef.current) return;
    stopSpeaking();
    setResult(null);
    setRobotMood('');
    setError('');
    setQuiet(false);
    setLiveText('');
    setStatus('listening');

    const listener = createListener({
      lang: getRecognitionLang('english'),
      levelRef,
      onState: (s) => setStatus((cur) => (cur === 'listening' || cur === 'hearing' ? s : cur)),
      onInterim: setLiveText,
      onQuiet: () => setQuiet(true),
      onFinal: (text) => {
        listenerRef.current = null;
        setStatus('idle');
        setQuiet(false);
        setLiveText('');
        if (text) scoreAndSpeak(text);
      },
      onError: (code) => {
        listenerRef.current = null;
        setStatus('idle');
        setQuiet(false);
        setLiveText('');
        setError(micErrorMessage(code));
      },
    });
    listenerRef.current = listener;
    await listener.start();
  }

  function toggleMic() {
    if (status === 'idle') startListening();
    else if (listenerRef.current) listenerRef.current.stop();
  }

  function submitTyped(e) {
    e.preventDefault();
    if (!typed.trim()) return;
    stopSpeaking();
    scoreAndSpeak(typed);
    setTyped('');
  }

  function markKnown() {
    if (!current) return;
    clearWeakWord(current.word);
    const w = refreshList();
    setIndex((i) => (w.length ? i % w.length : 0));
    setResult(null);
    setRobotMood('');
  }

  function next() {
    if (listenerRef.current) { listenerRef.current.cancel(); listenerRef.current = null; }
    stopSpeaking();
    setStatus('idle');
    setLiveText('');
    const w = refreshList();
    setIndex((i) => (w.length ? (i + 1) % w.length : 0));
    setResult(null);
    setRobotMood('');
    setError('');
    setTyped('');
  }

  const listening = status === 'listening' || status === 'hearing';
  const label =
    status === 'listening' ? 'Listening… say the word'
    : status === 'hearing' ? 'I can hear you 👂'
    : 'Tap the mic and say the word';

  if (!current) {
    return (
      <div className="mode weak-mode">
        <div className="readmode-robot">
          <RobotAvatar size={84} state="idle" mood="happy" label="Word coach" />
        </div>
        <div className="passage-card">
          <p className="passage-text empty-text">
            No weak words yet — nice! Practice in Word practice, Read paragraphs or Tongue twisters,
            and any words you often miss will show up here so you can drill just those.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mode weak-mode">
      <div className="readmode-robot">
        <RobotAvatar size={84} state={status} mood={robotMood} label="Word coach" />
      </div>

      <div className="chips">
        {words.map((w, i) => (
          <button
            key={w.word}
            className={'chip' + (i === index % words.length ? ' active' : '')}
            onClick={() => { setIndex(i); setResult(null); setRobotMood(''); }}
          >
            {w.word} <span className="miss-count">×{w.miss}</span>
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
          Your browser doesn't support voice capture — type the word below instead.
        </div>
      )}

      <div className="passage-card">
        <div className="level">Missed {current.miss}×</div>
        <p className="passage-text word-text">{current.word}</p>

        <div className="row">
          <button className="btn ghost" onClick={() => hear(1)}><Icon name="volume" size={18} /> Hear it</button>
          <button className="btn ghost" onClick={() => hear(0.6)}><Icon name="gauge" size={18} /> Slowly</button>
        </div>

        {micSupported && (
          <div className="read-controls">
            <VoiceWave levelRef={levelRef} state={status} />
            <MicOrb state={status} levelRef={levelRef} onClick={toggleMic} />
            <span className={'mic-label ' + status}>{label}</span>
            {listening && liveText && <div className="live-transcript">“{liveText}”<span className="caret" /></div>}
            {quiet && (
              <div className="quiet-note">
                <Icon name="activity" size={16} /> The mic looks silent — check it isn't muted and try again.
              </div>
            )}
          </div>
        )}
        {error && <div className="quiet-note error">{error}</div>}

        <form className="type-check" onSubmit={submitTyped}>
          <input
            type="text"
            placeholder="Or type the word…"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          <button type="submit" disabled={!typed.trim()}>Check</button>
        </form>
      </div>

      {result && (
        <div className="result-card" key={result.spoken + index}>
          <ScoreRing value={result.accuracy} />
          <p className="you-said">You said: “{result.spoken}”</p>
          <div className="row">
            <button className="btn ghost" onClick={startListening} disabled={!micSupported}><Icon name="replay" size={18} /> Try again</button>
            {result.ok && <button className="btn ghost" onClick={markKnown}><Icon name="check" size={18} /> I know this now</button>}
            <button className="btn solid" onClick={next}>Next word <Icon name="arrow-right" size={18} /></button>
          </div>
        </div>
      )}
    </div>
  );
}
