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
import { PASSAGES } from '../data/passages';
import { scoreReading } from '../lib/tutorBrain';
import { recordReadScore, recordWordResult } from '../lib/stats';
import { clean, progressThrough } from '../lib/text';
import MicOrb, { VoiceWave } from './MicOrb';
import RobotAvatar from './RobotAvatar';
import ScoreRing from './ScoreRing';
import Icon from './Icon';

export default function ReadMode({ onRead }) {
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState('idle'); // idle | listening | hearing
  const [liveText, setLiveText] = useState('');
  const [result, setResult] = useState(null);
  const [typed, setTyped] = useState('');
  const [quiet, setQuiet] = useState(false);
  const [error, setError] = useState('');
  const [micSupported] = useState(() => recognitionSupported());
  // New feature: the robot's face reacts to how well you read
  const [robotMood, setRobotMood] = useState('');
  const levelRef = useRef(0);
  const listenerRef = useRef(null);
  const passage = PASSAGES[index];

  const displayWords = useMemo(() => passage.text.split(/\s+/), [passage]);
  const tokens = useMemo(() => displayWords.map((w) => clean(w).join('')), [displayWords]);
  const progress = status === 'idle' && !liveText ? 0 : progressThrough(tokens, liveText);

  useEffect(() => () => {
    if (listenerRef.current) listenerRef.current.cancel();
    stopSpeaking();
  }, []);

  function hear(rate) {
    stopSpeaking();
    speak(passage.text, { rate });
  }

  function scoreAndSpeak(spoken) {
    const r = scoreReading(passage.text, spoken);
    setResult({ spoken, ...r });
    setRobotMood(r.accuracy >= 90 ? 'happy' : r.accuracy < 50 ? 'oops' : '');
    recordReadScore(r.accuracy);
    r.words.forEach((w) => recordWordResult(w.word, w.ok));
    onRead?.();
    const feedback =
      r.accuracy >= 90
        ? `Great job! You read that ${r.accuracy} percent accurately.`
        : r.accuracy >= 60
        ? `Good try — ${r.accuracy} percent accurate. Listen again and try once more.`
        : `Let's try again — I understood ${r.accuracy} percent of that sentence.`;
    speak(feedback);
  }

  async function startReading() {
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
    if (status === 'idle') startReading();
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
    setIndex((i) => (i + 1) % PASSAGES.length);
    setResult(null);
    setRobotMood('');
    setError('');
    setTyped('');
  }

  const listening = status === 'listening' || status === 'hearing';
  const label =
    status === 'listening' ? 'Listening… read the sentence aloud'
    : status === 'hearing' ? 'I can hear you 👂 — keep going'
    : 'Tap the mic and read the sentence';

  return (
    <div className="mode read-mode">
      <div className="readmode-robot">
        <RobotAvatar size={84} state={status} mood={robotMood} label="Reading coach" />
      </div>

      {insecureContext() && (
        <div className="banner">
          <Icon name="alert" size={18} /> The microphone is blocked on this address (http:// over the network). Use{' '}
          <code>localhost</code>, or run <code>npm run dev:https</code> and open the https:// link.
        </div>
      )}
      {!micSupported && (
        <div className="banner">
          Your browser (common on iPhone Safari) doesn't support voice capture — type what you
          read below instead and it'll still be scored. "Hear it first" still speaks out loud.
        </div>
      )}

      <div className="passage-card">
        <div className="level">Level {passage.level}</div>
        <p className="passage-text">
          {displayWords.map((w, i) => {
            const cls = listening || liveText
              ? i < progress ? 'w read' : i === progress ? 'w now' : 'w'
              : 'w';
            return <span key={i} className={cls}>{w} </span>;
          })}
        </p>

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
                <Icon name="activity" size={16} /> The mic looks silent. Check the input device, that it isn't muted, and your
                volume — the bars should jump when you talk.
              </div>
            )}
          </div>
        )}
        {error && <div className="quiet-note error">{error}</div>}

        <form className="type-check" onSubmit={submitTyped}>
          <input
            type="text"
            placeholder="Or type what you read…"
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
          <div className="word-check">
            {result.words.map((w, i) => (
              <span key={i} className={w.ok ? 'ok' : 'miss'} style={{ animationDelay: `${i * 70}ms` }}>
                {w.word}
              </span>
            ))}
          </div>
          <div className="row">
            <button className="btn ghost" onClick={startReading} disabled={!micSupported}><Icon name="replay" size={18} /> Try again</button>
            <button className="btn solid" onClick={next}>Next sentence <Icon name="arrow-right" size={18} /></button>
          </div>
        </div>
      )}
    </div>
  );
}
