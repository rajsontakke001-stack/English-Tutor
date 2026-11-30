// Plays a lesson aloud as a queue of short segments, each in its own language:
//   English word -> meaning (target language) -> explanation -> example (EN) -> translation ...
// Supports real Pause / Resume / Stop.
//   * Each segment is spoken by the free natural server voice (/api/tts, see serverTts.js) or by a
//     voice installed on the device — whichever fits the language/accent and the Voice settings.
// A tiny external store (useLearnVoice) lets React show the state without prop drilling.
import { useSyncExternalStore } from 'react';
import { speakServer, stopServer, pauseServer, resumeServer } from './serverTts';
import { getVoicePrefs, getAccent, readVoices, synthesisSupported, resolveVoice } from './voices';
import { getLanguage } from '../../../shared/languages';

// ---------- state store ----------
const IDLE = { phase: 'idle', key: null, index: -1, total: 0, error: null, notice: null };
let snap = IDLE;
const subs = new Set();
function set(patch) {
  snap = { ...snap, ...patch };
  subs.forEach((f) => f());
}
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const getLearnVoice = () => snap;
export function useLearnVoice() {
  return useSyncExternalStore(subscribe, getLearnVoice, getLearnVoice);
}

// ---------- helpers ----------
const ERROR_TEXT = {
  unsupported: "This browser can't speak aloud. Try Chrome, Edge or Safari.",
  'not-allowed': 'Your browser blocked the sound. Tap Speak again.',
  'synthesis-failed': "The voice couldn't speak that. Try again, or pick another language.",
  'audio-busy': 'The speaker is busy. Try again in a second.',
  'language-unavailable': 'No voice for this language is installed on this device.',
};

/** English segments follow the learner's chosen accent (regional-language accents fall back to Indian English). */
function englishLang() {
  const accent = getAccent(getVoicePrefs().accent);
  return accent.regional ? 'en-IN' : accent.speechLang;
}

function wantedTag(code) {
  return code === 'en' ? englishLang() : getLanguage(code).speech;
}

function pickVoice(code) {
  const voices = readVoices();
  if (!voices.length) return { voice: null, loaded: false };
  const want = wantedTag(code).toLowerCase();
  const primary = want.split('-')[0];
  const norm = (v) => String(v.lang || '').replace('_', '-').toLowerCase();
  const exact = voices.find((v) => norm(v) === want);
  const same = voices.find((v) => norm(v).split('-')[0] === primary);
  return { voice: exact || same || null, loaded: true };
}

/** Call inside a click handler: unlocks speech on Safari/iOS, which only speaks after a tap. */
export function primeSpeech() {
  if (!synthesisSupported()) return;
  try {
    const u = new SpeechSynthesisUtterance('');
    u.volume = 0;
    window.speechSynthesis.speak(u);
  } catch { /* best effort */ }
}

// ---------- playback engine ----------
let run = null; // the one active lesson playback
let seq = 0;

function finish(r) {
  if (run !== r) return;
  run = null;
  set(IDLE);
}

function failRun(r, code, message) {
  if (run !== r) return;
  run = null;
  stopServer();
  try { if (synthesisSupported()) window.speechSynthesis.cancel(); } catch { /* noop */ }
  set({ ...IDLE, error: { code, message: message || ERROR_TEXT[code] || ERROR_TEXT['synthesis-failed'] } });
}

function playIndex(r) {
  if (run !== r) return;
  if (r.paused) { r.deferred = true; return; } // paused between two segments: start the next one on Resume
  if (r.i >= r.segs.length) { finish(r); return; }

  const seg = r.segs[r.i];
  set({ index: r.i, key: seg.key });
  const next = () => {
    if (run !== r) return;
    r.i += 1;
    playIndex(r);
  };

  const plan = serverPlan(seg);
  if (plan) speakCloud(r, seg, next, plan);
  else speakBrowser(r, seg, next);
}

/** { lang, tld, label } when the free server voice should speak this segment, otherwise null (device voice). */
function serverPlan(seg) {
  const prefs = getVoicePrefs();
  const mode = prefs.voiceMode || 'auto';
  if (mode === 'device') return null;
  if (seg.lang === 'en') {
    const accent = getAccent(prefs.accent);
    const english = accent.regional ? getAccent('indian') : accent;
    const res = resolveVoice({ ...prefs, accent: english.key }, readVoices());
    return res.server ? { lang: 'en', tld: english.tts.tld, label: english.label } : null;
  }
  const L = getLanguage(seg.lang);
  if (!L.tts) return null; // no free server voice for this language
  if (mode === 'natural') return { lang: L.tts, tld: 'com', label: L.name };
  return pickVoice(seg.lang).voice ? null : { lang: L.tts, tld: 'com', label: L.name }; // auto: device voice first
}

function speakCloud(r, seg, next, plan) {
  r.engine = 'cloud';
  let failure = null;
  speakServer(seg.text, {
    lang: plan.lang,
    tld: plan.tld,
    label: plan.label,
    rate: seg.rate || 1,
    // Pause pressed while the audio was still downloading: hold it as soon as it starts.
    onStart: () => { if (run === r && r.paused) pauseServer(); },
    onError: (code, message) => { failure = { code, message }; },
    onEnd: () => {
      if (run !== r) return; // stopped or replaced
      if (failure) failRun(r, failure.code, failure.message);
      else next();
    },
  });
}

function speakBrowser(r, seg, next) {
  r.engine = 'browser';
  if (!synthesisSupported()) { failRun(r, 'unsupported'); return; }
  const synth = window.speechSynthesis;

  const u = new SpeechSynthesisUtterance(seg.text);
  const { voice, loaded } = pickVoice(seg.lang);
  if (voice) {
    u.voice = voice;
    u.lang = voice.lang;
  } else {
    u.lang = wantedTag(seg.lang);
    if (loaded && seg.lang !== 'en') {
      set({ notice: `No ${getLanguage(seg.lang).name} voice was found on this device, so it may sound wrong. Install a ${getLanguage(seg.lang).name} voice in your system settings, or try Chrome or Edge.` });
    }
  }
  u.rate = seg.rate || 0.95;

  u.onend = () => { if (run === r && r.cur === u) { r.cur = null; next(); } };
  u.onerror = (e) => {
    if (run !== r || r.cur !== u) return;
    const code = e && e.error;
    if (code === 'canceled' || code === 'interrupted') return; // we stopped it ourselves
    r.cur = null;
    failRun(r, code === 'not-allowed' ? 'not-allowed' : code === 'language-unavailable' ? 'language-unavailable' : 'synthesis-failed');
  };
  r.cur = u; // keep a reference so the browser doesn't garbage-collect it mid-speech

  // Speaking right after cancel() is silent in some Chrome versions, so wait a beat.
  setTimeout(() => {
    if (run !== r || r.cur !== u) return;
    try {
      synth.resume();
      synth.speak(u);
    } catch {
      failRun(r, 'synthesis-failed');
    }
  }, 60);
}

// ---------- public controls ----------
/** segments: [{ key, text, lang: 'en' | language code, rate? }] */
export function playSegments(segments) {
  stopPlayback();
  const segs = (segments || []).filter((s) => s && s.text && String(s.text).trim());
  if (!segs.length) return;
  const r = { id: ++seq, segs, i: 0, paused: false, deferred: false, restart: false, engine: null, cur: null };
  run = r;
  set({ phase: 'playing', key: segs[0].key, index: 0, total: segs.length, error: null, notice: null });
  playIndex(r);
}

export function pausePlayback() {
  const r = run;
  if (!r || r.paused) return;
  r.paused = true;
  set({ phase: 'paused' });
  if (r.engine === 'cloud') {
    pauseServer();
  } else if (r.engine === 'browser' && r.cur) {
    const synth = window.speechSynthesis;
    try { synth.pause(); } catch { /* noop */ }
    // Some browsers (e.g. Chrome on Android) ignore pause(): stop the sentence and redo it on Resume.
    setTimeout(() => {
      if (run === r && r.paused && r.cur && !synth.paused) {
        r.restart = true;
        r.cur = null;
        try { synth.cancel(); } catch { /* noop */ }
      }
    }, 150);
  }
}

export function resumePlayback() {
  const r = run;
  if (!r || !r.paused) return;
  r.paused = false;
  set({ phase: 'playing' });
  if (r.deferred || r.restart) {
    r.deferred = false;
    r.restart = false;
    playIndex(r);
  } else if (r.engine === 'cloud') {
    resumeServer();
  } else if (r.engine === 'browser') {
    try { window.speechSynthesis.resume(); } catch { /* noop */ }
  }
}

export function stopPlayback() {
  const wasRunning = Boolean(run);
  run = null; // first, so the end/cancel events of what we stop below are ignored
  stopServer();
  try { if (synthesisSupported()) window.speechSynthesis.cancel(); } catch { /* noop */ }
  if (wasRunning || snap.phase !== 'idle' || snap.error || snap.notice) set(IDLE);
}

// ---------- lesson -> segments ----------
/**
 * What gets read aloud, in order: the English word (slowly), its meaning and explanation in
 * the chosen language, then each English example followed by its translation.
 */
export function buildSegments(lesson, languageCode, { examples = true, slow = false } = {}) {
  const L = languageCode;
  const wordRate = slow ? 0.7 : 0.85;
  const talkRate = slow ? 0.85 : 1;
  const segs = [];
  segs.push({ key: 'word', text: lesson.headword, lang: 'en', rate: lesson.kind === 'sentence' ? talkRate * 0.95 : wordRate });
  segs.push({ key: 'meaning', text: lesson.meaning, lang: L, rate: talkRate });
  segs.push({ key: 'explanation', text: lesson.explanation, lang: L, rate: talkRate });
  if (examples) segs.push(...exampleSegments(lesson, L, { slow }, null));
  return segs;
}

/** Segments for one example (index) or for all examples (index === null). */
export function exampleSegments(lesson, languageCode, { slow = false } = {}, index = null) {
  const talkRate = slow ? 0.85 : 1;
  const out = [];
  lesson.examples.forEach((ex, i) => {
    if (index !== null && i !== index) return;
    out.push({ key: 'ex' + i, text: ex.english, lang: 'en', rate: slow ? 0.8 : 0.92 });
    if (languageCode !== 'en' && ex.translation) out.push({ key: 'ex' + i, text: ex.translation, lang: languageCode, rate: talkRate });
  });
  return out;
}
