import { useState, useRef, useEffect, useMemo } from 'react';
import {
  recognitionSupported,
  createListener,
  getRecognitionLang,
  speak,
  stopSpeaking,
  insecureContext,
  micErrorMessage,
} from '../lib/speech';
import { WORDS } from '../data/words';
import { wordAccuracy } from '../lib/text';
import { recordWordResult } from '../lib/stats';
import ScoreRing from './ScoreRing';
import MicOrb, { VoiceWave } from './MicOrb';
import RobotAvatar from './RobotAvatar';
import Icon from './Icon';

const LEVELS = [1, 2, 3, 4];

export default function WordPractice({ onPractice }) {
  const [level, setLevel] = useState(0); // 0 = all levels
  const pool = useMemo(() => (level ? WORDS.filter((w) => w.level === level) : WORDS), [level]);
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState('idle'); // idle | listening | hearing
  const [liveText, setLiveText] = useState('');
  const [result, setResult] = useState(null);
  const [typed, setTyped] = useState('');
  const [quiet, setQuiet] = useState(false);
  const [error, setError] = useState('');
  const [micSupported] = useState(() => recognitionSupported());
  const [robotMood, setRobotMood] = useState('');
  const levelRef = useRef(0);
  const listenerRef = useRef(null);
  const entry = pool[index % pool.length] || pool[0];
  const word = entry ? entry.word : '';

  useEffect(() => () => {
    if (listenerRef.current) listenerRef.current.cancel();
    stopSpeaking();
  }, []);

  useEffect(() => {
    setIndex(0);
    setResult(null);
    setRobotMood('');
  }, [level]);

  function hear(rate) {
    stopSpeaking();
    speak(word, { rate });
  }

  function scoreAndSpeak(spoken) {
    const acc = wordAccuracy(word, spoken);
    const ok = acc >= 70;
    setResult({ spoken, accuracy: acc, ok });
    setRobotMood(acc >= 85 ? 'happy' : acc < 40 ? 'oops' : '');
    recordWordResult(word, ok);
    onPractice?.();
    const feedback =
      acc >= 85 ? `Nice! That was ${word}.`
      : acc >= 60 ? "Close — listen again and try once more."
      : "Let's try that word again.";
    speak(feedback);
  }

  async function startListening() {
    if (listenerRef.current) return;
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

  function next() {
    if (listenerRef.current) { listenerRef.current.cancel(); listenerRef.current = null; }
    stopSpeaking();
    setStatus('idle');
    setLiveText('');
    setIndex((i) => (i + 1) % pool.length);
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

  return (
    <div className="mode word-mode">
      <div className="readmode-robot">
        <RobotAvatar size={84} state={status} mood={robotMood} label="Word coach" />
      </div>

      <div className="chips">
        <button className={'chip' + (level === 0 ? ' active' : '')} onClick={() => setLevel(0)}>All levels</button>
        {LEVELS.map((l) => (
          <button key={l} className={'chip' + (level === l ? ' active' : '')} onClick={() => setLevel(l)}>
            Level {l}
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
          Your browser doesn't support voice capture — type the word below instead and it'll still be scored.
        </div>
      )}

      <div className="passage-card">
        <div className="level">Level {entry ? entry.level : 1}</div>
        <p className="passage-text word-text">{word}</p>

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
                <Icon name="activity" size={16} /> The mic looks silent. Check it isn't muted and try again, speaking right after you tap.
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
            <button className="btn solid" onClick={next}>Next word <Icon name="arrow-right" size={18} /></button>
          </div>
        </div>
      )}
    </div>
  );
}
