import { useState, useRef, useEffect } from 'react';
import {
  recognitionSupported,
  createListener,
  getRecognitionLang,
  stopSpeaking,
  insecureContext,
  micErrorMessage,
} from '../lib/speech';
import { wordAccuracy } from '../lib/text';
import { WORDS } from '../data/words';
import { recordWordResult, recordSprintScore, getStats } from '../lib/stats';
import { VoiceWave } from './MicOrb';
import RobotAvatar from './RobotAvatar';
import Icon from './Icon';

const DURATION = 60;

function pickWord(prev) {
  if (WORDS.length <= 1) return WORDS[0].word;
  let w;
  do { w = WORDS[Math.floor(Math.random() * WORDS.length)].word; } while (w === prev);
  return w;
}

export default function SprintMode({ onPractice }) {
  const [phase, setPhase] = useState('ready'); // ready | running | done
  const [timeLeft, setTimeLeft] = useState(DURATION);
  const [current, setCurrent] = useState('');
  const [score, setScore] = useState(0);
  const [misses, setMisses] = useState(0);
  const [status, setStatus] = useState('idle');
  const [flash, setFlash] = useState('');
  const [error, setError] = useState('');
  const [micSupported] = useState(() => recognitionSupported());
  const [best, setBest] = useState(() => getStats().bestSprint || 0);
  const levelRef = useRef(0);
  const listenerRef = useRef(null);
  const runningRef = useRef(false);
  const timerRef = useRef(null);
  const wordRef = useRef('');
  const scoreRef = useRef(0);
  const missRef = useRef(0);

  useEffect(() => () => stopAll(), []);

  function stopAll() {
    runningRef.current = false;
    if (listenerRef.current) { listenerRef.current.cancel(); listenerRef.current = null; }
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    stopSpeaking();
  }

  function listenNext() {
    if (!runningRef.current) return;
    setStatus('listening');
    const listener = createListener({
      lang: getRecognitionLang('english'),
      levelRef,
      onState: (s) => { if (runningRef.current) setStatus(s); },
      onFinal: (text) => {
        listenerRef.current = null;
        if (!runningRef.current) return;
        const acc = text ? wordAccuracy(wordRef.current, text) : 0;
        const ok = acc >= 65;
        recordWordResult(wordRef.current, ok);
        setFlash(ok ? 'ok' : 'miss');
        setTimeout(() => setFlash(''), 350);
        if (ok) { scoreRef.current += 1; setScore(scoreRef.current); onPractice?.(); }
        else { missRef.current += 1; setMisses(missRef.current); }
        const w = pickWord(wordRef.current);
        wordRef.current = w;
        setCurrent(w);
        listenNext();
      },
      onError: (code) => {
        listenerRef.current = null;
        if (!runningRef.current) return;
        if (code === 'not-allowed' || code === 'insecure' || code === 'no-mic' || code === 'busy') {
          setError(micErrorMessage(code));
          finish();
          return;
        }
        // Transient errors (e.g. no-speech) — just keep going on the same word.
        setTimeout(listenNext, 300);
      },
    });
    listenerRef.current = listener;
    listener.start();
  }

  function start() {
    stopAll();
    setError('');
    scoreRef.current = 0;
    missRef.current = 0;
    setScore(0);
    setMisses(0);
    const w = pickWord('');
    wordRef.current = w;
    setCurrent(w);
    setTimeLeft(DURATION);
    setPhase('running');
    runningRef.current = true;
    timerRef.current = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) { finish(); return 0; }
        return t - 1;
      });
    }, 1000);
    listenNext();
  }

  function finish() {
    runningRef.current = false;
    if (listenerRef.current) { listenerRef.current.cancel(); listenerRef.current = null; }
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    setStatus('idle');
    setPhase('done');
    const s = recordSprintScore(scoreRef.current);
    setBest(s.bestSprint);
  }

  const mood = phase === 'done' && scoreRef.current > 0 && scoreRef.current >= best ? 'happy' : '';

  return (
    <div className="mode sprint-mode">
      <div className="readmode-robot">
        <RobotAvatar size={84} state={phase === 'running' ? status : 'idle'} mood={mood} label="Sprint coach" />
      </div>

      {insecureContext() && (
        <div className="banner">
          <Icon name="alert" size={18} /> The microphone is blocked on this address (http:// over the network). Use{' '}
          <code>localhost</code>, or run <code>npm run dev:https</code> and open the https:// link.
        </div>
      )}
      {!micSupported && (
        <div className="banner">
          Your browser doesn't support voice capture, so 60s sprint needs a browser like Chrome.
        </div>
      )}

      {phase === 'ready' && micSupported && (
        <div className="passage-card">
          <p className="passage-text empty-text">
            Say as many words correctly as you can in {DURATION} seconds — a new word pops up the
            moment you get one right.
          </p>
          {best > 0 && <p className="you-said"><Icon name="trophy" size={15} /> Best so far: {best} words</p>}
          <div className="row">
            <button className="btn solid" onClick={start}><Icon name="play" size={16} /> Start sprint</button>
          </div>
        </div>
      )}

      {phase === 'running' && (
        <div className="passage-card">
          <div className="sprint-top">
            <span className="level"><Icon name="timer" size={14} /> {timeLeft}s</span>
            <span className="level sprint-score"><Icon name="check" size={14} strokeWidth={3} /> {score}</span>
          </div>
          <p className={'passage-text word-text sprint-word ' + flash}>{current}</p>
          <VoiceWave levelRef={levelRef} state={status} />
          <span className={'mic-label ' + status}>
            {status === 'hearing' ? 'I can hear you 👂' : 'Listening… say the word'}
          </span>
          <div className="row" style={{ marginTop: '1rem' }}>
            <button className="btn ghost" onClick={finish}><Icon name="stop" size={16} /> Stop</button>
          </div>
        </div>
      )}

      {phase === 'done' && (
        <div className="result-card" style={{ borderTop: 'none', paddingTop: 0 }}>
          <div className="score">{score} word{score === 1 ? '' : 's'}</div>
          <p className="you-said">
            {misses > 0 ? `${misses} miss${misses === 1 ? '' : 'es'} along the way. ` : 'Clean run — no misses! '}
            {score > 0 && score >= best ? '🏆 New best!' : best > 0 ? `Best: ${best}` : ''}
          </p>
          {error && <div className="quiet-note error">{error}</div>}
          <div className="row">
            <button className="btn solid" onClick={start}><Icon name="replay" size={18} /> Sprint again</button>
          </div>
        </div>
      )}
    </div>
  );
}
