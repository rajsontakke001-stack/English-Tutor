import { useState, useRef, useEffect } from 'react';
import { speak, stopSpeaking, insecureContext } from '../lib/speech';
import { PASSAGES } from '../data/passages';
import RobotAvatar from './RobotAvatar';
import Icon from './Icon';

export default function RecordCompare({ onRecord }) {
  const [index, setIndex] = useState(0);
  const [recState, setRecState] = useState('idle'); // idle | recording | recorded
  const [audioURL, setAudioURL] = useState(null);
  const [error, setError] = useState('');
  const [supported] = useState(() => !!(navigator.mediaDevices && window.MediaRecorder));
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const streamRef = useRef(null);
  const audioURLRef = useRef(null);
  const passage = PASSAGES[index];

  useEffect(() => {
    audioURLRef.current = audioURL;
  }, [audioURL]);

  useEffect(() => () => {
    stopStream();
    stopSpeaking();
    if (audioURLRef.current) URL.revokeObjectURL(audioURLRef.current);
  }, []);

  function stopStream() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  async function startRecording() {
    setError('');
    if (insecureContext()) {
      setError('Recording needs a secure address — open this on localhost or via https://.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mr = new MediaRecorder(stream);
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        if (audioURLRef.current) URL.revokeObjectURL(audioURLRef.current);
        setAudioURL(URL.createObjectURL(blob));
        setRecState('recorded');
        stopStream();
        onRecord?.();
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecState('recording');
    } catch (err) {
      const n = err && err.name;
      setError(
        n === 'NotAllowedError' || n === 'SecurityError'
          ? 'Microphone permission is blocked. Allow it in your browser settings and try again.'
          : n === 'NotFoundError'
          ? 'No microphone was found.'
          : 'Could not start recording — try a different browser (Chrome or Safari).'
      );
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }

  function playNative(rate) {
    stopSpeaking();
    speak(passage.text, { rate });
  }

  function next() {
    stopRecording();
    stopStream();
    stopSpeaking();
    if (audioURLRef.current) URL.revokeObjectURL(audioURLRef.current);
    setAudioURL(null);
    setRecState('idle');
    setError('');
    setIndex((i) => (i + 1) % PASSAGES.length);
  }

  return (
    <div className="mode record-mode">
      <div className="readmode-robot">
        <RobotAvatar size={84} state={recState === 'recording' ? 'listening' : 'idle'} label="Recording coach" />
      </div>

      {!supported && (
        <div className="banner">
          Recording isn't supported in this browser — try a recent version of Chrome or Safari.
        </div>
      )}

      <div className="passage-card">
        <div className="level">Level {passage.level}</div>
        <p className="passage-text">{passage.text}</p>

        <div className="row">
          <button className="btn ghost" onClick={() => playNative(1)}><Icon name="volume" size={18} /> Native voice</button>
          <button className="btn ghost" onClick={() => playNative(0.6)}><Icon name="gauge" size={18} /> Slowly</button>
        </div>

        {supported && (
          <div className="record-controls">
            <button
              className={'record-btn ' + recState}
              onClick={recState === 'recording' ? stopRecording : startRecording}
              aria-label={recState === 'recording' ? 'Stop recording' : 'Start recording'}
            >
              {recState === 'recording' ? <Icon name="stop" size={34} /> : <Icon name="mic" size={34} />}
            </button>
            <span className="mic-label">
              {recState === 'recording' ? 'Recording… tap to stop'
                : recState === 'recorded' ? 'Tap to record again'
                : 'Tap to record yourself reading it'}
            </span>
          </div>
        )}
        {error && <div className="quiet-note error">{error}</div>}

        {audioURL && (
          <div className="compare-card">
            <p className="compare-label"><Icon name="headphones" size={17} /> Your recording — compare it to the native voice above</p>
            <audio className="compare-audio" src={audioURL} controls />
          </div>
        )}

        <div className="row" style={{ marginTop: '1rem' }}>
          <button className="btn solid" onClick={next}>Next sentence <Icon name="arrow-right" size={18} /></button>
        </div>
      </div>
    </div>
  );
}
