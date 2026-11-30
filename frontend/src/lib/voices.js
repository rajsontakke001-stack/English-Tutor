// Voice accent selection: accent catalogue, dynamic voice matching against the
// voices the browser actually has, and a tiny persisted preferences store.
//
// Nothing here promises a voice exists. resolveVoice() always reports whether it
// found an exact match, had to fall back, or found nothing at all.
import { useState, useEffect, useSyncExternalStore } from 'react';

const KEY = 'cv_voice_prefs_v1';

// speechLang  – BCP-47 tag used for text-to-speech matching
// recLang     – what the microphone should recognise when we are scoring ENGLISH text
// convLang    – what the microphone recognises in free conversation (Speak freely)
// fallbacks   – other speech languages to try, in order, when no exact voice exists
export const ACCENTS = [
  { key: 'indian', label: 'Indian English', flag: '🇮🇳', speechLang: 'en-IN', recLang: 'en-IN', convLang: 'en-IN', fallbacks: ['en-GB', 'en-US'], sample: 'English', tts: { lang: 'en', tld: 'co.in' } },
  { key: 'american', label: 'American English', flag: '🇺🇸', speechLang: 'en-US', recLang: 'en-US', convLang: 'en-US', fallbacks: [], sample: 'English', tts: { lang: 'en', tld: 'com' } },
  { key: 'british', label: 'British English', flag: '🇬🇧', speechLang: 'en-GB', recLang: 'en-GB', convLang: 'en-GB', fallbacks: ['en-IE', 'en-AU'], sample: 'English', tts: { lang: 'en', tld: 'co.uk' } },
  { key: 'australian', label: 'Australian English', flag: '🇦🇺', speechLang: 'en-AU', recLang: 'en-AU', convLang: 'en-AU', fallbacks: ['en-GB'], sample: 'English', tts: { lang: 'en', tld: 'com.au' } },
  { key: 'canadian', label: 'Canadian English', flag: '🇨🇦', speechLang: 'en-CA', recLang: 'en-CA', convLang: 'en-CA', fallbacks: ['en-US'], sample: 'English', tts: { lang: 'en', tld: 'ca' } },
  { key: 'irish', label: 'Irish English', flag: '🇮🇪', speechLang: 'en-IE', recLang: 'en-IE', convLang: 'en-IE', fallbacks: ['en-GB'], sample: 'English', tts: { lang: 'en', tld: 'ie' } },
  // There is no standard BCP-47 tag for Scottish English voices; a few systems expose one as
  // "en-scotland" or by name (e.g. "Fiona"). Otherwise the British server voice is used.
  { key: 'scottish', label: 'Scottish English', flag: '🏴', speechLang: 'en-GB', recLang: 'en-GB', convLang: 'en-GB', fallbacks: ['en-GB'], sample: 'English', scottish: true, tts: { lang: 'en', tld: 'co.uk' } },
  { key: 'southafrican', label: 'South African English', flag: '🇿🇦', speechLang: 'en-ZA', recLang: 'en-ZA', convLang: 'en-ZA', fallbacks: ['en-GB'], sample: 'English', tts: { lang: 'en', tld: 'co.za' } },
  // Regional languages: the voice speaks in that language, but when we SCORE English text the
  // microphone keeps listening for English (en-IN) so scoring stays accurate.
  { key: 'hindi', label: 'Hindi', flag: '🇮🇳', speechLang: 'hi-IN', recLang: 'en-IN', convLang: 'hi-IN', fallbacks: ['en-IN', 'en-GB', 'en-US'], sample: 'हिंदी', regional: true, tts: { lang: 'hi', tld: 'com' }, test: 'नमस्ते! यह हिंदी आवाज़ है। आइए साथ में अभ्यास करें।' },
  { key: 'marathi', label: 'Marathi', flag: '🇮🇳', speechLang: 'mr-IN', recLang: 'en-IN', convLang: 'mr-IN', fallbacks: [], sample: 'मराठी', regional: true, tts: { lang: 'mr', tld: 'com' }, test: 'नमस्कार! हा मराठी आवाज आहे. चला एकत्र सराव करूया.' },
  { key: 'gujarati', label: 'Gujarati', flag: '🇮🇳', speechLang: 'gu-IN', recLang: 'en-IN', convLang: 'gu-IN', fallbacks: ['hi-IN', 'en-IN', 'en-GB', 'en-US'], sample: 'ગુજરાતી', regional: true, tts: { lang: 'gu', tld: 'com' }, test: 'નમસ્તે! આ ગુજરાતી અવાજ છે. ચાલો સાથે અભ્યાસ કરીએ.' },
  { key: 'bengali', label: 'Bengali', flag: '🇮🇳', speechLang: 'bn-IN', recLang: 'en-IN', convLang: 'bn-IN', fallbacks: ['en-IN', 'en-GB', 'en-US'], sample: 'বাংলা', regional: true, tts: { lang: 'bn', tld: 'com' }, test: 'নমস্কার! এটি বাংলা কণ্ঠস্বর।' },
  { key: 'tamil', label: 'Tamil', flag: '🇮🇳', speechLang: 'ta-IN', recLang: 'en-IN', convLang: 'ta-IN', fallbacks: ['en-IN', 'en-GB', 'en-US'], sample: 'தமிழ்', regional: true, tts: { lang: 'ta', tld: 'com' }, test: 'வணக்கம்! இது தமிழ் குரல்.' },
  { key: 'telugu', label: 'Telugu', flag: '🇮🇳', speechLang: 'te-IN', recLang: 'en-IN', convLang: 'te-IN', fallbacks: ['en-IN', 'en-GB', 'en-US'], sample: 'తెలుగు', regional: true, tts: { lang: 'te', tld: 'com' }, test: 'నమస్కారం! ఇది తెలుగు స్వరం.' },
  { key: 'kannada', label: 'Kannada', flag: '🇮🇳', speechLang: 'kn-IN', recLang: 'en-IN', convLang: 'kn-IN', fallbacks: ['en-IN', 'en-GB', 'en-US'], sample: 'ಕನ್ನಡ', regional: true, tts: { lang: 'kn', tld: 'com' }, test: 'ನಮಸ್ಕಾರ! ಇದು ಕನ್ನಡ ಧ್ವನಿ.' },
  { key: 'malayalam', label: 'Malayalam', flag: '🇮🇳', speechLang: 'ml-IN', recLang: 'en-IN', convLang: 'ml-IN', fallbacks: ['en-IN', 'en-GB', 'en-US'], sample: 'മലയാളം', regional: true, tts: { lang: 'ml', tld: 'com' }, test: 'നമസ്കാരം! ഇത് മലയാളം ശബ്ദമാണ്.' },
  { key: 'punjabi', label: 'Punjabi', flag: '🇮🇳', speechLang: 'pa-IN', recLang: 'en-IN', convLang: 'pa-IN', fallbacks: ['hi-IN', 'en-IN', 'en-GB', 'en-US'], sample: 'ਪੰਜਾਬੀ', regional: true, tts: { lang: 'pa', tld: 'com' }, test: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ! ਇਹ ਪੰਜਾਬੀ ਆਵਾਜ਼ ਹੈ।' },
];

export const DEFAULT_ACCENT = 'indian';

// auto    – a matching voice on this device if there is one, otherwise the free natural server voice
// natural – always the free natural server voice (same accent on every device; needs internet)
// device  – only voices installed on this device (works offline; accents may fall back)
export const VOICE_MODES = ['auto', 'natural', 'device'];

export function getAccent(key) {
  return ACCENTS.find((a) => a.key === key) || ACCENTS[0];
}

// ---------- persisted preferences ----------
function loadPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        accent: ACCENTS.some((a) => a.key === raw.accent) ? raw.accent : DEFAULT_ACCENT,
        voiceURI: typeof raw.voiceURI === 'string' ? raw.voiceURI : '',
        voiceName: typeof raw.voiceName === 'string' ? raw.voiceName : '',
        voiceLang: typeof raw.voiceLang === 'string' ? raw.voiceLang : '',
        voiceMode: VOICE_MODES.includes(raw.voiceMode) ? raw.voiceMode : 'auto',
      };
    }
  } catch {
    /* corrupted or blocked storage — use defaults */
  }
  return { accent: DEFAULT_ACCENT, voiceURI: '', voiceName: '', voiceLang: '', voiceMode: 'auto' };
}

let prefs = loadPrefs();
const listeners = new Set();

function commit(next) {
  prefs = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* private mode / storage full — settings still work for this session */
  }
  listeners.forEach((fn) => fn());
}

export function getVoicePrefs() {
  return prefs;
}

export function setAccent(key) {
  // Changing accent clears any manually chosen voice (it probably belongs to the old accent).
  commit({ ...prefs, accent: getAccent(key).key, voiceURI: '', voiceName: '', voiceLang: '' });
}

export function setVoiceChoice(voice) {
  if (!voice) commit({ ...prefs, voiceURI: '', voiceName: '', voiceLang: '' });
  else commit({ ...prefs, voiceURI: voice.voiceURI || '', voiceName: voice.name || '', voiceLang: voice.lang || '' });
}

export function setVoiceMode(mode) {
  if (VOICE_MODES.includes(mode)) commit({ ...prefs, voiceMode: mode });
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useVoicePrefs() {
  return useSyncExternalStore(subscribe, getVoicePrefs, getVoicePrefs);
}

// ---------- reading the browser's voices ----------
export function synthesisSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance !== 'undefined';
}

export function readVoices() {
  if (!synthesisSupported()) return [];
  try {
    return window.speechSynthesis.getVoices() || [];
  } catch {
    return [];
  }
}

// Voices load asynchronously (Chrome/Edge) and some browsers never fire
// `voiceschanged`, so we also poll briefly.
export function useVoices() {
  const [voices, setVoices] = useState(readVoices);
  useEffect(() => {
    if (!synthesisSupported()) return undefined;
    const synth = window.speechSynthesis;
    const refresh = () => {
      const v = readVoices();
      setVoices((old) => (old.length === v.length && old.every((o, i) => o.voiceURI === v[i].voiceURI) ? old : v));
    };
    refresh();
    synth.addEventListener?.('voiceschanged', refresh);
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      refresh();
      if (tries >= 10) clearInterval(timer);
    }, 400);
    return () => {
      synth.removeEventListener?.('voiceschanged', refresh);
      clearInterval(timer);
    };
  }, []);
  return voices;
}

const norm = (lang) => String(lang || '').replace(/_/g, '-').toLowerCase();

function langMatches(voice, target) {
  const l = norm(voice.lang);
  const t = norm(target);
  // "en-in" matches "en-in" and Android's "en-in-x-ene-network"
  return l === t || l.startsWith(t + '-');
}

function isEnglish(voice) {
  return norm(voice.lang).startsWith('en');
}

function pickBest(list) {
  return list.find((v) => v.default) || list[0] || null;
}

// Voices that genuinely belong to this accent on this device.
export function voicesForAccent(accent, voices) {
  if (accent.scottish) {
    return voices.filter((v) => norm(v.lang).includes('scotland') || /fiona|scottish/i.test(v.name));
  }
  return voices.filter((v) => langMatches(v, accent.speechLang));
}

export function accentAvailable(accent, voices) {
  return voicesForAccent(accent, voices).length > 0;
}

/** The best voice installed on THIS device for the accent (no server involved). */
function resolveDeviceVoice(prefsIn, voicesIn) {
  const accent = getAccent(prefsIn.accent);
  if (!synthesisSupported()) {
    return { accent, voice: null, status: 'unsupported', message: "This browser can't speak aloud, so the tutor's voice isn't available. You can still read the tutor's replies on screen." };
  }
  if (!voicesIn.length) {
    return { accent, voice: null, status: 'none', message: `Your browser hasn't listed any voices (yet), so it will use its default voice. If it stays silent, check your system's text-to-speech settings.` };
  }

  // 1. A voice the user picked by hand and which still exists on this device.
  if (prefsIn.voiceURI || prefsIn.voiceName) {
    const chosen =
      voicesIn.find((v) => prefsIn.voiceURI && v.voiceURI === prefsIn.voiceURI) ||
      voicesIn.find((v) => prefsIn.voiceName && v.name === prefsIn.voiceName && (!prefsIn.voiceLang || v.lang === prefsIn.voiceLang));
    if (chosen) {
      return { accent, voice: chosen, status: 'chosen', message: `Using your chosen voice: ${chosen.name} (${chosen.lang}).` };
    }
  }

  // 2. A real voice for the selected accent.
  const exact = pickBest(voicesForAccent(accent, voicesIn));
  if (exact) {
    return { accent, voice: exact, status: 'exact', message: `Using ${exact.name} (${exact.lang}).` };
  }

  // 3. Fallbacks, nearest first.
  for (const lang of accent.fallbacks) {
    const v = pickBest(voicesIn.filter((x) => langMatches(x, lang)));
    if (v) {
      return {
        accent,
        voice: v,
        status: 'fallback',
        message: `No ${accent.label} voice is installed on this device, so ${v.name} (${v.lang}) is used instead. Installing a ${accent.label} voice in your system's speech settings would give a closer match.`,
      };
    }
  }
  const anyEnglish = pickBest(voicesIn.filter(isEnglish));
  if (anyEnglish && !accent.regional) {
    return {
      accent,
      voice: anyEnglish,
      status: 'fallback',
      message: `No ${accent.label} voice is installed on this device, so ${anyEnglish.name} (${anyEnglish.lang}) is used instead.`,
    };
  }
  return { accent, voice: null, status: 'none', message: `No ${accent.label} voice was found on this device, so your browser's default voice will be used.` };
}

/**
 * Work out which voice to use.
 * status: 'unsupported' | 'none' | 'exact' | 'chosen' (user's manual pick) | 'fallback'
 *         | 'cloud' (the free natural server voice; `server` = { lang, tld })
 */
export function resolveVoice(prefsIn = prefs, voicesIn = readVoices()) {
  const accent = getAccent(prefsIn.accent);
  const device = resolveDeviceVoice(prefsIn, voicesIn);
  const mode = prefsIn.voiceMode || 'auto';
  const deviceIsGood = device.status === 'exact' || device.status === 'chosen';
  const useServer = !!accent.tts && (mode === 'natural' || (mode === 'auto' && !deviceIsGood));
  if (!useServer) return { ...device, server: null };
  const why = mode === 'natural'
    ? 'You chose the natural server voice.'
    : `No ${accent.label} voice is installed on this device, so`;
  return {
    accent,
    voice: null,
    status: 'cloud',
    server: { lang: accent.tts.lang, tld: accent.tts.tld },
    message: mode === 'natural'
      ? `${why} Free ${accent.label} voice from the server — same accent on every device. Needs an internet connection.`
      : `${why} the free natural ${accent.label} voice from the server is used. Needs an internet connection.`,
  };
}

/** Speech-recognition language. purpose: 'english' (scoring English text) | 'conversation' (Speak freely). */
export function getRecognitionLang(purpose = 'english') {
  const accent = getAccent(prefs.accent);
  return purpose === 'conversation' ? accent.convLang : accent.recLang;
}

/** If the browser rejects a recognition language, which one to try next. */
export function recognitionFallback(lang) {
  const l = norm(lang);
  if (l === 'en-us') return null;
  if (l.startsWith('en')) return 'en-US';
  return 'en-IN';
}

export function testSentence(accent, resolved) {
  if (accent.regional && accent.test) {
    // Native-script text only when something can really speak that language.
    const canSpeak = (resolved.server && resolved.server.lang === accent.tts.lang) || (resolved.voice && langMatches(resolved.voice, accent.speechLang));
    if (canSpeak) return accent.test;
  }
  const name = accent.regional ? 'the tutor' : `the ${accent.label}`;
  return `Hello! This is ${name} voice. Let's practice speaking together.`;
}
