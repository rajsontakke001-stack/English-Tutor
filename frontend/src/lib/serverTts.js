// Free "natural" voice through the backend (/api/tts → Google Translate voice). No key, no billing.
//   * Works for every language with a server voice (see languages.js) and, for English, for
//     every accent (US, UK, Australian, Indian, Canadian, Irish, South African).
//   * Long text is cut into short pieces; the next piece is downloaded while the current one plays.
//   * Real pause / resume / stop, speed through playbackRate, and clear error messages.
import { useSyncExternalStore } from 'react';

const ENDPOINT = '/api/tts';
const CHUNK_CHARS = 180; // the server accepts at most 200 characters per request
const CACHE_MAX = 40;

// ---------- errors ----------
const MESSAGES = {
  'proxy-unreachable': "the /api/tts service wasn't found. Run the app with `npm run dev` or `npm start` (a plain static host has no backend).",
  network: "couldn't reach the voice service. Check your internet connection and retry.",
  quota: 'the free voice service is busy right now. Wait a minute, then retry.',
  'rate-limited': 'too many voice requests in a short time. Wait a minute, then retry.',
  upstream: 'the free voice service had a problem. Retry in a moment, or choose "This device" in Voice settings.',
  'empty-audio': 'no audio came back. Retry.',
  'language-not-supported': 'there is no free server voice for this language. A voice installed on your device is used instead.',
  'origin-not-allowed': "this website isn't allowed to use the voice service (TTS_ALLOWED_ORIGINS).",
  'text-too-long': 'this text is too long for one request.',
  'autoplay-blocked': 'your browser blocked audio playback. Tap Retry — a click allows sound.',
  playback: "the audio was received but couldn't be played.",
  'bad-request': 'the request was not accepted.',
};

export class VoiceError extends Error {
  constructor(code, label = 'Voice') {
    super(`${label} voice error: ${MESSAGES[code] || 'something went wrong.'}`);
    this.name = 'VoiceError';
    this.code = code;
  }
}
const isAbort = (e) => e && e.name === 'AbortError';

// ---------- status store (drives the floating status bar + Voice settings) ----------
const IDLE = { phase: 'idle', label: '', error: null };
let status = IDLE;
const subs = new Set();
function setStatus(next) {
  status = next;
  subs.forEach((f) => f());
}
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const getServerVoiceStatus = () => status;
export function useServerVoiceStatus() {
  return useSyncExternalStore(subscribe, getServerVoiceStatus, getServerVoiceStatus);
}
export function dismissServerError() {
  if (status.phase === 'error') setStatus(IDLE);
}

// ---------- text -> short pieces ----------
export function splitText(text, max = CHUNK_CHARS) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?।॥؟。！？]+[.!?।॥؟。！？]*\s*/g) || [clean];
  const chunks = [];
  let cur = '';
  const push = () => { if (cur.trim()) chunks.push(cur.trim()); cur = ''; };
  for (const s of sentences) {
    if (s.length > max) {
      push();
      let piece = '';
      for (const w of s.split(' ')) {
        if ((piece + ' ' + w).trim().length > max && piece) { chunks.push(piece.trim()); piece = ''; }
        if (w.length > max) {
          for (let i = 0; i < w.length; i += max) chunks.push(w.slice(i, i + max));
        } else piece += (piece ? ' ' : '') + w;
      }
      if (piece.trim()) chunks.push(piece.trim());
    } else if ((cur + s).length > max) {
      push();
      cur = s;
    } else cur += s;
  }
  push();
  return chunks;
}

// ---------- calling the backend ----------
async function requestAudio(text, lang, tld, label, signal) {
  const url = `${ENDPOINT}?text=${encodeURIComponent(text)}&lang=${encodeURIComponent(lang)}&tld=${encodeURIComponent(tld)}`;
  let res;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if (isAbort(e)) throw e;
    throw new VoiceError('network', label);
  }
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  const type = res.headers.get('content-type') || '';
  if (!res.ok) {
    let code = res.status === 404 || res.status === 405 ? 'proxy-unreachable' : 'upstream';
    try { const j = await res.json(); if (j && j.error && j.error.code) code = j.error.code; } catch { /* not JSON */ }
    throw new VoiceError(code, label);
  }
  if (!/audio|octet-stream/i.test(type)) throw new VoiceError('proxy-unreachable', label); // SPA fallback page: no backend running
  const blob = await res.blob();
  if (blob.size < 200) throw new VoiceError('empty-audio', label);
  return blob;
}

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
});

async function requestWithRetry(text, lang, tld, label, signal) {
  try {
    return await requestAudio(text, lang, tld, label, signal);
  } catch (e) {
    if (isAbort(e) || !(e instanceof VoiceError) || (e.code !== 'network' && e.code !== 'upstream' && e.code !== 'empty-audio')) throw e;
    await sleep(700, signal);
    return requestAudio(text, lang, tld, label, signal);
  }
}

// small in-memory cache so replaying a line is instant; failures are never cached
const cache = new Map();
async function getAudio(text, lang, tld, label, signal) {
  const key = `${tld}|${lang}|${text}`;
  if (cache.has(key)) {
    const hit = cache.get(key);
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const blob = await requestWithRetry(text, lang, tld, label, signal);
  cache.set(key, blob);
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return blob;
}

// ---------- playback ----------
// One shared <audio> element, "unlocked" on the first tap so later, non-click playback
// (e.g. the tutor replying on its own) isn't blocked by Safari/iOS.
let player = null;
function getPlayer() {
  if (!player) {
    player = new Audio();
    player.preload = 'auto';
    try { player.preservesPitch = true; player.webkitPreservesPitch = true; } catch { /* older browsers */ }
  }
  return player;
}

function silentWavUrl() {
  const bytes = new Uint8Array(46);
  const v = new DataView(bytes.buffer);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 38, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, 2, true);
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
}

if (typeof window !== 'undefined' && typeof Audio !== 'undefined') {
  const unlock = () => {
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    try {
      if (session) return;
      const p = getPlayer();
      const url = silentWavUrl();
      p.src = url;
      const r = p.play();
      const done = () => { try { p.pause(); } catch { /* noop */ } URL.revokeObjectURL(url); };
      if (r && r.then) r.then(done, done); else done();
    } catch { /* unlocking is best-effort */ }
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
}

let session = null; // the one active speak request
let seq = 0;
let lastRequest = null;

const callSafe = (fn, ...args) => { try { fn && fn(...args); } catch (e) { console.error(e); } };

function endSession(s, nextStatus, err) {
  if (s.ended) return;
  s.ended = true;
  s.abort.abort();
  if (s.cleanupPlay) {
    try { getPlayer().pause(); } catch { /* noop */ }
    s.cleanupPlay();
    s.resolvePlay && s.resolvePlay();
  }
  if (session === s) session = null;
  setStatus(nextStatus);
  if (err) callSafe(s.onError, err.code, err.message);
  callSafe(s.onEnd);
}

function playBlob(s, blob) {
  return new Promise((resolve, reject) => {
    const p = getPlayer();
    const url = URL.createObjectURL(blob);
    const cleanup = () => {
      p.onplaying = p.onended = p.onerror = null;
      URL.revokeObjectURL(url);
      s.cleanupPlay = null;
    };
    s.cleanupPlay = cleanup;
    s.resolvePlay = resolve;
    p.onplaying = () => {
      if (s.ended || s.started) return;
      s.started = true;
      setStatus({ phase: 'playing', label: s.label, error: null });
      callSafe(s.onStart);
    };
    p.onended = () => { cleanup(); resolve(); };
    p.onerror = () => { cleanup(); reject(new VoiceError('playback', s.label)); };
    p.defaultPlaybackRate = s.rate; // set before src: loading a new source resets the speed
    p.playbackRate = s.rate;
    p.src = url;
    const r = p.play();
    if (r && r.catch) {
      r.catch((err) => {
        cleanup();
        reject(new VoiceError(err && err.name === 'NotAllowedError' ? 'autoplay-blocked' : 'playback', s.label));
      });
    }
  });
}

export function stopServer() {
  if (session) endSession(session, IDLE);
}
export function pauseServer() {
  if (session && session.started && !session.ended) { try { getPlayer().pause(); } catch { /* noop */ } }
}
export function resumeServer() {
  if (session && session.started && !session.ended) {
    try { const r = getPlayer().play(); if (r && r.catch) r.catch(() => {}); } catch { /* noop */ }
  }
}
export const serverVoiceBusy = () => status.phase === 'loading' || status.phase === 'playing';

/**
 * speakServer(text, { lang, tld, rate, label, onStart, onEnd, onError })
 *   lang  – voice language ('en', 'hi', 'mr', …)   tld – English accent domain ('co.in', 'co.uk', …)
 * onEnd fires exactly once (finished, stopped or failed); onError(code, message) fires before it on failure.
 */
export function speakServer(text, opts = {}) {
  stopServer();
  lastRequest = { text, opts };
  const lang = opts.lang || 'en';
  const tld = opts.tld || 'com';
  const label = opts.label || 'Natural';
  const rate = Number.isFinite(opts.rate) && opts.rate > 0 ? Math.min(2, Math.max(0.5, opts.rate)) : 1;
  const s = { id: ++seq, abort: new AbortController(), ended: false, started: false, label, rate, onStart: opts.onStart, onEnd: opts.onEnd, onError: opts.onError };
  session = s;

  const failWith = (err) => endSession(s, { phase: 'error', label, error: { code: err.code, message: err.message } }, err);
  const chunks = splitText(text);
  if (!chunks.length) { endSession(s, IDLE); return; }
  setStatus({ phase: 'loading', label, error: null });

  (async () => {
    try {
      let current = getAudio(chunks[0], lang, tld, label, s.abort.signal);
      for (let i = 0; i < chunks.length; i++) {
        const blob = await current;
        if (s.ended) return;
        current = i + 1 < chunks.length ? getAudio(chunks[i + 1], lang, tld, label, s.abort.signal) : null;
        if (current) current.catch(() => {});
        await playBlob(s, blob);
        if (s.ended) return;
      }
      endSession(s, IDLE);
    } catch (e) {
      if (s.ended || isAbort(e)) return;
      failWith(e instanceof VoiceError ? e : new VoiceError('upstream', label));
    }
  })();
}

/** Run the last request again (after an error). */
export function retryServer() {
  if (lastRequest) speakServer(lastRequest.text, lastRequest.opts);
}

/** 'configured' | 'unreachable' — asks the backend, does not synthesise anything. */
export async function checkServerVoice() {
  try {
    const res = await fetch(ENDPOINT, { method: 'GET' });
    const data = await res.json();
    return data && data.ok ? 'configured' : 'unreachable';
  } catch {
    return 'unreachable';
  }
}
