// Browser speech helpers (Web Speech API) — no server, no key.
//
// Why this file was rewritten (mic "not hearing" problems it fixes):
//  1. Recognition used en-US only; Indian-accent English is recognised much
//     better with en-IN (falls back to en-US if the browser lacks it).
//  2. It was one-shot with no interim results, so a tiny pause or a late start
//     ended the session with nothing. Now: interim results + one silent retry.
//  3. There was no feedback, so you couldn't tell if the mic heard anything.
//     Now: a live level meter (real on desktop, event-driven on phones) and a
//     live transcript.
//  4. Permission / HTTPS / "mic busy" failures were silent. Now they're
//     detected up-front and explained.
//  5. Tutor voice: Chrome can garbage-collect an utterance mid-speech (onend
//     never fires) — we keep a reference to it.

import { resolveVoice, recognitionFallback, getRecognitionLang, readVoices } from './voices';
import { speakServer, stopServer } from './serverTts';

// Accent selection: speak() uses the voice picked in Settings (see voices.js) and
// pass getRecognitionLang('english' | 'conversation') as `lang` to createListener.
export { getRecognitionLang };

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

export function recognitionSupported() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function insecureContext() {
  return !window.isSecureContext;
}

export function micErrorMessage(code) {
  switch (code) {
    case 'insecure':
      return "The browser blocks the microphone on this address because it isn't secure (http:// over Wi-Fi). Open the app on localhost, or run `npm run dev:https` and open the https:// address (accept the certificate warning once).";
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission is blocked. Tap the 🔒 icon next to the address bar → allow Microphone → reload the page, then tap the mic again.';
    case 'no-mic':
    case 'audio-capture':
      return 'No microphone was found. Plug one in (or check your system input device) and try again.';
    case 'busy':
      return 'The microphone is being used by another app or tab. Close it and try again.';
    case 'network':
      return "Speech recognition needs internet (Chrome sends audio to Google's service). Check your connection. Brave and some in-app browsers don't support it — try Chrome.";
    case 'unsupported':
      return "This browser doesn't support speech recognition (common on Firefox and iPhone Safari). Use Chrome or Edge, or type your reply instead.";
    case 'language-not-supported':
      return "Your browser can't recognise the selected language for the microphone. Pick another accent in Voice settings, or type your reply instead.";
    case 'no-speech':
      return "I didn't hear anything. Watch the bars — they should move when you talk. Tap the mic and start speaking right away.";
    default:
      return `Mic problem (${code}). You can type your reply instead.`;
  }
}

// Opens the mic once so permission problems surface with a clear reason.
// On desktop the stream is kept for the live level meter; on phones we release
// it immediately (Android Chrome can't share the mic with SpeechRecognition).
async function openMic() {
  if (insecureContext() || !navigator.mediaDevices?.getUserMedia) {
    return { ok: false, code: 'insecure' };
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    // Release the mic straight away: holding our own stream while SpeechRecognition
    // is running can starve it of audio on some laptops / Bluetooth headsets.
    stream.getTracks().forEach((t) => t.stop());
    return { ok: true, stream: null };
  } catch (err) {
    const n = err && err.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') return { ok: false, code: 'not-allowed' };
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return { ok: false, code: 'no-mic' };
    if (n === 'NotReadableError' || n === 'AbortError') return { ok: false, code: 'busy' };
    return { ok: false, code: n || 'unknown' };
  }
}

/**
 * createListener({ lang, levelRef, onState, onInterim, onFinal, onError, onQuiet })
 *   levelRef  – a React ref; .current is kept at 0..1 (mic loudness) for animation
 *   onState   – 'listening' (waiting for you) | 'hearing' (voice detected)
 *   onInterim – live transcript text while you speak
 *   onFinal   – final text ('' if you tapped stop without saying anything)
 *   onError   – error code (see micErrorMessage)
 *   onQuiet   – desktop only: mic open for ~4s but totally silent
 * Returns { start():Promise<boolean>, stop(), cancel() }
 */
export function createListener({ lang = 'en-IN', levelRef, onState, onInterim, onFinal, onError, onQuiet }) {
  const SRClass = window.SpeechRecognition || window.webkitSpeechRecognition;
  const MAX_RETRIES = 1;

  let rec = null;
  let curLang = lang;
  let stopped = false;
  let settled = false;
  let retries = 0;
  let pendingRetry = false;
  let lastError = null;
  let finalText = '';
  let interimText = '';
  let speechOn = false;

  let stream = null;
  let audioCtx = null;
  let raf = null;
  let synthTimer = null;
  let quietTimer = null;
  let maxLevel = 0;

  const setLevel = (v) => { if (levelRef) levelRef.current = v; };

  function startMeter(s) {
    stream = s;
    maxLevel = 0;
    if (s) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AC();
        const src = audioCtx.createMediaStreamSource(s);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);
        const buf = new Uint8Array(analyser.fftSize);
        const tick = () => {
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) {
            const x = (buf[i] - 128) / 128;
            sum += x * x;
          }
          const rms = Math.sqrt(sum / buf.length);
          const target = Math.min(1, rms * 7);
          maxLevel = Math.max(maxLevel, target);
          setLevel((levelRef ? levelRef.current : 0) * 0.55 + target * 0.45);
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        quietTimer = setTimeout(() => {
          if (!settled && maxLevel < 0.03 && !speechOn && onQuiet) onQuiet();
        }, 4000);
        return;
      } catch (e) {
        /* fall through to synthetic meter */
      }
    }
    // Phones: we can't tap the mic ourselves, so animate from recognition events.
    synthTimer = setInterval(() => {
      const cur = levelRef ? levelRef.current : 0;
      setLevel(speechOn ? 0.35 + Math.random() * 0.55 : cur * 0.5);
    }, 70);
  }

  function stopMeter() {
    if (raf) cancelAnimationFrame(raf);
    if (synthTimer) clearInterval(synthTimer);
    if (quietTimer) clearTimeout(quietTimer);
    raf = synthTimer = quietTimer = null;
    if (audioCtx) { try { audioCtx.close(); } catch (e) { /* noop */ } audioCtx = null; }
    if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
    setLevel(0);
  }

  function finish() {
    if (settled) return;
    settled = true;
    stopMeter();
    const text = (finalText + ' ' + interimText).replace(/\s+/g, ' ').trim();
    if (text) onFinal(text);
    else if (stopped) onFinal('');
    else onError('no-speech');
  }

  function fail(code) {
    if (settled) return;
    settled = true;
    stopMeter();
    onError(code);
  }

  function begin() {
    rec = new SRClass();
    rec.lang = curLang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    rec.onstart = () => onState && onState('listening');
    const heard = () => { speechOn = true; onState && onState('hearing'); };
    rec.onsoundstart = heard;
    rec.onspeechstart = heard;
    rec.onspeechend = () => { speechOn = false; };

    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += ' ' + r[0].transcript;
        else interim += r[0].transcript;
      }
      interimText = interim;
      heard();
      onInterim && onInterim((finalText + ' ' + interim).replace(/\s+/g, ' ').trim());
    };

    rec.onerror = (e) => {
      if (e.error === 'aborted') return;
      if (e.error === 'language-not-supported') {
        // The browser can't recognise this accent/language: step down to a nearby one.
        const next = recognitionFallback(curLang);
        if (next && next !== curLang) {
          curLang = next;
          pendingRetry = true;
          return;
        }
      }
      if (e.error === 'no-speech' && retries < MAX_RETRIES) {
        pendingRetry = true;
        return;
      }
      lastError = e.error;
    };

    rec.onend = () => {
      if (settled) return;
      speechOn = false;
      const hasText = (finalText + interimText).trim().length > 0;
      if (!stopped && !hasText && !lastError && (pendingRetry || retries < MAX_RETRIES)) {
        pendingRetry = false;
        retries += 1;
        setTimeout(() => { if (!stopped && !settled) { try { begin(); } catch (err) { fail('start-failed'); } } }, 200);
        return;
      }
      if (lastError && !hasText) { fail(lastError); return; }
      finish();
    };

    rec.start();
  }

  return {
    async start() {
      if (!SRClass) { fail('unsupported'); return false; }
      const access = await openMic();
      if (!access.ok) { fail(access.code); return false; }
      startMeter(access.stream);
      try {
        begin();
      } catch (err) {
        fail('start-failed');
        return false;
      }
      return true;
    },
    // Finish now, using whatever was heard so far.
    stop() {
      stopped = true;
      try { rec && rec.stop(); } catch (e) { /* already stopped */ }
      setTimeout(finish, 1500); // safety net if onend never fires
    },
    // Throw everything away (e.g. component unmounted).
    cancel() {
      stopped = true;
      settled = true;
      try { rec && rec.abort(); } catch (e) { /* noop */ }
      stopMeter();
    },
  };
}

// ---------- Tutor voice (text-to-speech) ----------
let currentUtterance = null; // keep a reference so Chrome doesn't GC it mid-speech

/**
 * speak(text, { rate, pitch, onStart, onEnd, onError })
 * Uses the accent / voice chosen in Voice settings. Falls back gracefully (see
 * resolveVoice) and never throws. onError(code) is called for real failures
 * ('unsupported', 'synthesis-failed', ...) and onEnd always fires once.
 */
export function speak(text, { rate = 0.95, pitch = 1, onStart, onEnd, onError } = {}) {
  // Decide ONCE which engine speaks: the free natural server voice (every accent, any language,
  // same sound on every device) or a voice installed on this device. See resolveVoice().
  const res = resolveVoice(undefined, readVoices());
  if (res.server) {
    if ('speechSynthesis' in window) { try { window.speechSynthesis.cancel(); } catch (e) { /* noop */ } }
    speakServer(text, { lang: res.server.lang, tld: res.server.tld, label: res.accent.label, rate, onStart, onEnd, onError });
    return;
  }
  stopServer(); // switching to a device voice must silence any server audio

  let ended = false;
  const finish = () => { if (!ended) { ended = true; onEnd && onEnd(); } };

  if (!('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance === 'undefined') {
    onError && onError('unsupported');
    finish();
    return;
  }
  const synth = window.speechSynthesis;
  try { synth.cancel(); } catch (e) { /* noop */ }

  const u = new SpeechSynthesisUtterance(text);
  u.rate = rate;
  u.pitch = pitch;
  u.onstart = () => onStart && onStart();
  u.onend = finish;
  u.onerror = (e) => {
    const code = e && e.error;
    // 'canceled' / 'interrupted' just mean we stopped it ourselves.
    if (code && code !== 'canceled' && code !== 'interrupted') onError && onError(code);
    finish();
  };
  currentUtterance = u;

  // Tiny delay after cancel() — speaking instantly after cancel is silent in some Chrome versions.
  // The voice is re-resolved inside the timeout so freshly loaded voices are picked up.
  setTimeout(() => {
    try {
      const r = resolveVoice(undefined, readVoices());
      if (r.voice) {
        u.voice = r.voice;
        u.lang = r.voice.lang;
      } else {
        u.lang = r.accent.speechLang;
      }
      synth.resume();
      synth.speak(u);
    } catch (err) {
      onError && onError('synthesis-failed');
      finish();
    }
  }, 60);
}

export function stopSpeaking() {
  stopServer();
  if ('speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch (e) { /* noop */ }
  }
}
