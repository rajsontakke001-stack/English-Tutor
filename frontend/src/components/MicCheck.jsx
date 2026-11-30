import { useEffect, useRef, useState } from 'react';
import { VoiceWave } from './MicOrb';
import { insecureContext, getRecognitionLang } from '../lib/speech';
import Icon from './Icon';

// Step-by-step mic diagnostic: (1) does the browser receive audio from the
// selected device? (2) does Chrome's speech recogniser hear it?
export default function MicCheck({ onClose }) {
  const levelRef = useRef(0);
  const peakRef = useRef(0);
  const streamRef = useRef(null);
  const ctxRef = useRef(null);
  const rafRef = useRef(null);
  const [devices, setDevices] = useState([]);
  const [deviceId, setDeviceId] = useState('');
  const [activeLabel, setActiveLabel] = useState('');
  const [peak, setPeak] = useState(0);
  const [meterErr, setMeterErr] = useState('');
  const [events, setEvents] = useState([]);
  const [verdict, setVerdict] = useState('');
  const [testing, setTesting] = useState(false);

  function stopMeter() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (ctxRef.current) { try { ctxRef.current.close(); } catch (e) { /* noop */ } ctxRef.current = null; }
    if (streamRef.current) { streamRef.current.getTracks().forEach((t) => t.stop()); streamRef.current = null; }
    levelRef.current = 0;
  }

  async function startMeter(id) {
    stopMeter();
    setMeterErr('');
    peakRef.current = 0;
    setPeak(0);
    if (insecureContext() || !navigator.mediaDevices?.getUserMedia) {
      setMeterErr('This page is not on a secure address (use localhost or https).');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: id ? { deviceId: { exact: id } } : true,
      });
      streamRef.current = stream;
      setActiveLabel(stream.getAudioTracks()[0]?.label || '');
      const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
      setDevices(list);
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      ctxRef.current = ctx;
      if (ctx.state === 'suspended') await ctx.resume();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      const tick = () => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) { const x = (buf[i] - 128) / 128; sum += x * x; }
        const lvl = Math.min(1, Math.sqrt(sum / buf.length) * 7);
        levelRef.current = levelRef.current * 0.55 + lvl * 0.45;
        peakRef.current = Math.max(peakRef.current, lvl);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      const n = err && err.name;
      setMeterErr(
        n === 'NotAllowedError' ? 'Microphone permission is blocked for this site (🔒 icon in the address bar → allow Microphone, then reload).'
        : n === 'NotFoundError' ? 'No microphone found.'
        : n === 'NotReadableError' ? 'The mic is in use by another app/tab or blocked by the system.'
        : `Could not open the mic (${n || 'unknown'}).`
      );
    }
  }

  useEffect(() => {
    startMeter('');
    const t = setInterval(() => setPeak(peakRef.current), 250);
    return () => { clearInterval(t); stopMeter(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pickDevice(id) {
    setDeviceId(id);
    startMeter(id);
  }

  function testRecognition() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setVerdict('❌ This browser has no speech recognition. Use Chrome or Edge.'); return; }
    stopMeter(); // test the recogniser on its own, with nothing else holding the mic
    setEvents([]);
    setVerdict('');
    setTesting(true);
    const t0 = performance.now();
    const seen = new Set();
    let text = '';
    let err = '';
    const log = (msg) => setEvents((e) => [...e, `${((performance.now() - t0) / 1000).toFixed(1)}s  ${msg}`]);
    const rec = new SR();
    rec.lang = getRecognitionLang('english');
    rec.interimResults = true;
    rec.continuous = false;
    const on = (name, msg) => { rec['on' + name] = () => { seen.add(name); log(msg); }; };
    on('start', 'recogniser started');
    on('audiostart', 'mic audio opened');
    on('soundstart', 'sound detected');
    on('speechstart', 'speech detected');
    on('speechend', 'speech ended');
    rec.onresult = (e) => {
      const r = e.results[e.results.length - 1];
      text = r[0].transcript;
      seen.add('result');
      log(`heard: “${text}”${r.isFinal ? ' (final)' : ''}`);
    };
    rec.onerror = (e) => { err = e.error; log(`ERROR: ${e.error}`); };
    rec.onend = () => {
      log('ended');
      setTesting(false);
      setVerdict(
        text ? '✅ Speech recognition works on this mic. If the app still fails, tell me and I will dig further.'
        : err === 'not-allowed' || err === 'service-not-allowed' ? '❌ Permission blocked (or the speech service is blocked). Allow the microphone for this site and reload.'
        : err === 'network' ? '❌ Chrome could not reach Google’s speech service. Check your internet / VPN / firewall.'
        : err === 'audio-capture' ? '❌ Chrome cannot open a microphone. Check the default input device.'
        : !seen.has('audiostart') ? '❌ The recogniser never received audio from the mic. Check the default input in Chrome settings.'
        : !seen.has('soundstart') ? '❌ Chrome opened the mic but heard only silence. The default input device is probably wrong, muted, or turned down.'
        : '⚠️ Sound was detected but no words were recognised. Speak clearly in English, a bit closer to the mic.'
      );
      startMeter(deviceId);
    };
    try {
      rec.start();
      log('say something in English…');
      setTimeout(() => { try { rec.stop(); } catch (e) { /* noop */ } }, 9000);
    } catch (e) {
      setTesting(false);
      setVerdict('❌ Could not start the recogniser.');
    }
  }

  const level = peak < 0.03 ? 'silent' : peak < 0.12 ? 'very low' : 'good';

  return (
    <div className="settings-overlay" onClick={onClose}>
      <div className="settings-panel" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2><Icon name="activity" size={22} /> Mic check</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>

        <p className="settings-explain"><strong>Step 1 — does the browser get sound from your mic?</strong> Say something: the bars should jump.</p>
        {meterErr ? (
          <div className="quiet-note error">{meterErr}</div>
        ) : (
          <>
            <VoiceWave levelRef={levelRef} state="hearing" />
            <div className="mc-line">Using: <strong>{activeLabel || '…'}</strong></div>
            <div className={'mc-line mc-' + level}>Loudest so far: {level === 'silent' ? 'nothing yet 🔇' : level === 'very low' ? 'very quiet 🔉' : 'good ✅'}</div>
            {devices.length > 1 && (
              <select className="mc-select" value={deviceId} onChange={(e) => pickDevice(e.target.value)}>
                <option value="">Default device</option>
                {devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>{d.label || 'Microphone'}</option>
                ))}
              </select>
            )}
            {level === 'silent' && (
              <div className="quiet-note">
                Nothing yet. Try another device in the list above. Also check that the mic isn't muted
                (keyboard key / headset switch) and that Windows/macOS lets browsers use the microphone
                (Privacy settings).
              </div>
            )}
          </>
        )}

        <p className="settings-explain" style={{ marginTop: '1.1rem' }}>
          <strong>Step 2 — does speech recognition hear you?</strong> Tap, then say “Hello, my name is …”.
        </p>
        <button className="btn solid" onClick={testRecognition} disabled={testing}>
          {testing ? 'Listening… speak now' : 'Test speech recognition'}
        </button>
        {events.length > 0 && <pre className="mc-log">{events.join('\n')}</pre>}
        {verdict && <div className="quiet-note">{verdict}</div>}

        <p className="key-warning" style={{ marginTop: '1rem' }}>
          Chrome’s speech recognition uses the browser’s own default mic, which can differ from the
          one above. If Step 1 works but Step 2 says “only silence”, set the right mic in Chrome →
          Settings → Privacy and security → Site settings → Microphone (or in your OS sound settings).
        </p>
      </div>
    </div>
  );
}
