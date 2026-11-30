// Free translation, no API key. Providers are tried in order:
//   1. Google Translate's public web endpoint (translate.googleapis.com, client=gtx)
//   2. MyMemory (api.mymemory.translated.net) – free tier, ~5,000 chars/day per IP
// Results are cached in memory so repeated words cost nothing.
import { fetchT, lru } from './_util.js';
import { translateCode } from '../../shared/languages.js';

const cache = lru(800);
const state = { google: { fails: 0, until: 0 }, mymemory: { fails: 0, until: 0 } };

export class TranslateError extends Error {
  constructor(message) { super(message); this.name = 'TranslateError'; }
}

// ---- Google (gtx) ----------------------------------------------------------------
export function parseGtx(data) {
  const segs = Array.isArray(data && data[0]) ? data[0] : [];
  let text = '';
  let translit = '';
  for (const s of segs) {
    if (!Array.isArray(s)) continue;
    if (typeof s[0] === 'string') text += s[0];
    else if (s[0] == null && typeof s[2] === 'string') translit += s[2]; // romanisation of the translation
  }
  const detected = typeof (data && data[2]) === 'string' ? data[2] : '';
  return { text: text.trim(), translit: translit.trim(), detected };
}

async function viaGoogle(text, from, to) {
  const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&dt=rm&dj=0'
    + `&sl=${encodeURIComponent(from)}&tl=${encodeURIComponent(to)}&q=${encodeURIComponent(text)}`;
  const res = await fetchT(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ChalkVoiceTutor/2.0)' } }, 8000);
  if (!res.ok) throw new TranslateError(`google ${res.status}`);
  const out = parseGtx(await res.json());
  if (!out.text) throw new TranslateError('google empty');
  return out;
}

// ---- MyMemory --------------------------------------------------------------------
function chunkBytes(text, max = 450) {
  if (Buffer.byteLength(text) <= max) return [text];
  const parts = text.match(/[^.!?।]+[.!?।]*\s*/g) || [text];
  const out = [];
  let cur = '';
  for (const p of parts) {
    if (Buffer.byteLength(cur + p) > max && cur) { out.push(cur.trim()); cur = ''; }
    cur += p;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

async function viaMyMemory(text, from, to) {
  const src = from === 'auto' ? 'Autodetect' : from;
  const pieces = [];
  for (const chunk of chunkBytes(text)) {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=${encodeURIComponent(src)}|${encodeURIComponent(to)}`;
    const res = await fetchT(url, {}, 8000);
    if (!res.ok) throw new TranslateError(`mymemory ${res.status}`);
    const data = await res.json();
    const t = data && data.responseData && data.responseData.translatedText;
    const status = Number(data && data.responseStatus);
    if (typeof t !== 'string' || !t || (status && status !== 200) || /MYMEMORY WARNING|INVALID/i.test(t)) {
      throw new TranslateError('mymemory rejected');
    }
    pieces.push(t);
  }
  return { text: pieces.join(' ').trim(), translit: '', detected: '' };
}

const PROVIDERS = [
  { id: 'google', run: viaGoogle },
  { id: 'mymemory', run: viaMyMemory },
];

export function translatorStatus() {
  const now = Date.now();
  return PROVIDERS.map((p) => ({ id: p.id, cooling: state[p.id].until > now }));
}

/** Translate `text` into our language code `to`. Returns { text, translit, detected, provider }. */
export async function translateOne(text, to, from = 'auto') {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) throw new TranslateError('empty');
  const tl = translateCode(to);
  const sl = from === 'auto' ? 'auto' : translateCode(from);
  const key = `${sl}|${tl}|${clean}`;
  const hit = cache.get(key);
  if (hit) return hit;

  let lastErr = null;
  const now = Date.now();
  const order = [...PROVIDERS].sort((a, b) => Number(state[a.id].until > now) - Number(state[b.id].until > now));
  for (const p of order) {
    try {
      let out;
      try { out = await p.run(clean, sl, tl); } catch (e) {
        if (p.id === 'google' && !(e instanceof TranslateError && /empty/.test(e.message))) out = await p.run(clean, sl, tl); // one quick retry
        else throw e;
      }
      state[p.id] = { fails: 0, until: 0 };
      const result = { ...out, provider: p.id };
      cache.set(key, result);
      return result;
    } catch (e) {
      lastErr = e;
      const s = state[p.id];
      s.fails += 1;
      if (s.fails >= 2) s.until = Date.now() + 30000;
    }
  }
  throw new TranslateError(lastErr ? lastErr.message : 'no provider');
}

/** Test helper: forget cool-downs and cached translations. */
export function _resetForTests() {
  for (const p of Object.keys(state)) state[p] = { fails: 0, until: 0 };
  cache.clear?.();
}

/** Diagnostics: try every translation provider on its own. */
export async function probeTranslate() {
  const out = [];
  for (const p of PROVIDERS) {
    const t0 = Date.now();
    try {
      const r = await p.run('Good morning', p.id === 'google' ? 'en' : 'en', 'hi');
      out.push({ id: p.id, ok: true, ms: Date.now() - t0, sample: r.text });
    } catch (e) {
      out.push({ id: p.id, ok: false, ms: Date.now() - t0, error: e.message });
    }
  }
  return out;
}
