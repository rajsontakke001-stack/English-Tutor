// Word / sentence lessons for "AI Word Meaning & Voice Learning".
//   GET  /api/meaning -> { ok, configured }
//   POST /api/meaning { text, language } -> { ok, language, lesson }
// Free, no key. A lesson is built from:
//   * dictionaryapi.dev (free English dictionary): IPA, part of speech, definition, examples, synonyms
//   * the translator (_translate.js): meaning / explanation / example translations in any language
//   * the free LLM chain (_llm.js), only when the dictionary has nothing (sentences, phrases, rare words)
import { getLanguage, isSupportedLanguage, MAX_INPUT_CHARS } from '../../shared/languages.js';
import { send, fail, readJson, clientIp, makeRateLimiter, originAllowed, fetchT, lru, pool } from './_util.js';
import { translateOne } from './_translate.js';
import { chat, extractJson } from './_llm.js';

const rateLimited = makeRateLimiter(() => Number(process.env.AI_RATE_LIMIT_PER_MIN) || 40);
const dictCache = lru(300);

const wrapIpa = (s) => {
  const t = String(s || '').trim().replace(/^\/|\/$/g, '');
  return t ? `/${t}/` : '';
};
const uniq = (a) => [...new Set(a)];

export function parseDictionary(data) {
  if (!Array.isArray(data) || !data.length) return null;
  let ipa = '';
  const defs = [];
  const examples = [];
  const synonyms = new Set();
  let pos = '';
  for (const entry of data) {
    if (!ipa && typeof entry.phonetic === 'string') ipa = entry.phonetic;
    for (const p of entry.phonetics || []) if (!ipa && p && p.text) ipa = p.text;
    for (const m of entry.meanings || []) {
      if (!pos) pos = m.partOfSpeech || '';
      (m.synonyms || []).forEach((s) => synonyms.add(s));
      for (const d of m.definitions || []) {
        if (d.definition) defs.push({ pos: m.partOfSpeech || '', text: d.definition });
        if (d.example) examples.push(d.example);
        (d.synonyms || []).forEach((s) => synonyms.add(s));
      }
    }
  }
  if (!defs.length) return null;
  return {
    ipa: wrapIpa(ipa),
    partOfSpeech: pos,
    definitions: defs.slice(0, 3),
    examples: uniq(examples.map((e) => e.replace(/\s+/g, ' ').trim())).slice(0, 3),
    synonyms: [...synonyms].filter((s) => /^[a-z'-]+( [a-z'-]+)?$/i.test(s)).slice(0, 4),
  };
}

async function lookupDictionary(word) {
  const key = word.toLowerCase();
  const hit = dictCache.get(key);
  if (hit !== undefined) return hit;
  const res = await fetchT(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(key)}`, {}, 6000);
  if (res.status === 404) { dictCache.set(key, null); return null; }
  if (!res.ok) throw new Error(`dictionary ${res.status}`);
  const out = parseDictionary(await res.json());
  dictCache.set(key, out);
  return out;
}

async function askModel(text, kind) {
  const system = 'You are a warm English teacher for beginners. Reply with ONLY a JSON object, no markdown.';
  const prompt = `Explain the English ${kind} below for a beginner (CEFR A1-A2).\n`
    + 'Return JSON: {"meaning": "one very simple English sentence saying what it means", '
    + '"examples": ["two short everyday English sentences (6-12 words) that use it"]}\n'
    + `<input>${text.replace(/[<>]/g, '')}</input>`;
  const out = await chat({ system, messages: [{ role: 'user', content: prompt }], maxTokens: 220, temperature: 0.3, timeoutMs: 8000, budgetMs: 10000 });
  const j = extractJson(out.text);
  if (!j) return null;
  const meaning = typeof j.meaning === 'string' ? j.meaning.trim().slice(0, 300) : '';
  const examples = (Array.isArray(j.examples) ? j.examples : []).filter((e) => typeof e === 'string' && e.trim()).map((e) => e.trim().slice(0, 200)).slice(0, 2);
  return { meaning, examples };
}

const safeTranslate = async (text, code, from) => {
  try { return (await translateOne(text, code, from)).text; } catch { return ''; }
};

export async function buildLesson(rawText, lang) {
  const text = rawText.replace(/\s+/g, ' ').trim();
  const words = text.split(' ').length;
  const kind = words === 1 ? 'word' : words <= 4 && !/[.!?]$/.test(text) ? 'phrase' : 'sentence';
  const isEn = lang.code === 'en';
  const notes = [];

  let dict = null;
  if (kind === 'word' && /^[\p{L}'-]+$/u.test(text)) {
    try { dict = await lookupDictionary(text); } catch { notes.push('The dictionary could not be reached, so some details are missing.'); }
  }

  // Meaning of the headword itself (also tells us whether the learner typed English).
  let headTr = null;
  if (!isEn) {
    try { headTr = await translateOne(text, lang.code, 'auto'); } catch { /* handled below */ }
  }
  const detected = headTr && headTr.detected ? headTr.detected.split('-')[0] : 'en';
  if (detected !== 'en' && detected !== 'auto') notes.push(`This looks like ${detected.toUpperCase()}, not English. Showing its translation.`);

  let englishMeaning = dict ? dict.definitions[0].text : '';
  let examples = dict ? dict.examples.slice() : [];

  // Ask the model only when the dictionary can't help.
  if (!dict || examples.length < 2) {
    try {
      const m = await askModel(text, kind);
      if (m) {
        if (!englishMeaning && m.meaning) englishMeaning = m.meaning;
        if (examples.length < 2) examples = uniq([...examples, ...m.examples]).slice(0, 3);
      }
    } catch { /* the model is optional */ }
  }
  if (!englishMeaning && detected !== 'en' && detected !== 'auto') {
    englishMeaning = await safeTranslate(text, 'en', 'auto');
  }

  const defsText = dict ? dict.definitions.slice(0, 2).map((d) => d.text).join(' ') : englishMeaning;
  const [meaningT, explanationT, ...exampleT] = await pool(
    [isEn ? null : 'm', isEn ? null : 'e', ...(isEn ? [] : examples.map((_, i) => `x${i}`))],
    4,
    async (job) => {
      if (job === null) return '';
      if (job === 'm') return headTr ? headTr.text : '';
      if (job === 'e') return defsText ? safeTranslate(defsText, lang.code, 'en') : '';
      return safeTranslate(examples[Number(job.slice(1))], lang.code, 'en');
    },
  ).then((r) => r.map((s) => (s.ok ? s.value : '')));

  const meaning = isEn ? (englishMeaning || text) : (meaningT || '');
  const explanation = isEn ? (defsText || meaning) : (explanationT || meaningT || '');
  if (!meaning) return null;
  if (!dict && !englishMeaning) notes.push('No dictionary entry was found, so this is a translation only.');

  return {
    headword: text,
    kind,
    partOfSpeech: dict ? dict.partOfSpeech : kind === 'word' ? '' : kind,
    pronunciation: { ipa: dict ? dict.ipa : '', respelling: '', native: '' },
    englishMeaning,
    meaning,
    explanation,
    examples: examples.map((english, i) => ({ english, translation: isEn ? '' : exampleT[i] || '' })),
    synonyms: dict ? dict.synonyms : [],
    note: notes.join(' '),
  };
}

export default async function handler(req, res) {
  if (!originAllowed(req, 'AI_ALLOWED_ORIGINS')) return fail(res, 403, 'origin-not-allowed', 'This origin is not allowed to use the AI service.');
  if (req.method === 'GET') return send(res, 200, { ok: true, configured: true, keyRequired: false });
  if (req.method !== 'POST') return fail(res, 405, 'method-not-allowed', 'Use POST.', { Allow: 'GET, POST' });
  if (rateLimited(clientIp(req))) return fail(res, 429, 'rate-limited', 'Too many requests. Wait a minute and try again.', { 'Retry-After': '60' });

  let body;
  try { body = await readJson(req); } catch (e) {
    return fail(res, e && e.tooLarge ? 413 : 400, 'bad-request', 'The request body is not valid JSON.');
  }
  if (!body || typeof body !== 'object') return fail(res, 400, 'bad-request', 'Missing request body.');
  const text = typeof body.text === 'string' ? body.text.replace(/\s+/g, ' ').trim() : '';
  if (!text) return fail(res, 400, 'bad-request', 'Type a word or sentence first.');
  if (text.length > MAX_INPUT_CHARS) return fail(res, 400, 'too-long', `Please keep it under ${MAX_INPUT_CHARS} characters.`);
  if (!isSupportedLanguage(body.language)) return fail(res, 400, 'bad-request', 'That language is not supported.');
  const lang = getLanguage(body.language);

  let lesson = null;
  try { lesson = await buildLesson(text, lang); } catch (e) {
    console.error('[meaning] failed:', e && e.message);
  }
  if (!lesson) return fail(res, 502, 'upstream', 'The free translation services could not be reached. Check your internet connection and try again.');
  return send(res, 200, { ok: true, language: lang.code, lesson });
}
