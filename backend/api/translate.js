// Word Translator backend.   POST /api/translate  { text, to: "hi" | ["hi","mr",...], from?: "auto" }
//   -> { ok, from, results: [{ code, name, native, text, translit, provider } | { code, error }] }
// Free, no API key (see _translate.js). GET returns a small status object.
import { LANGUAGES, getLanguage, isSupportedLanguage, MAX_TRANSLATE_CHARS } from '../../shared/languages.js';
import { send, fail, readJson, clientIp, makeRateLimiter, originAllowed, pool } from './_util.js';
import { translateOne, translatorStatus } from './_translate.js';

const rateLimited = makeRateLimiter(() => Number(process.env.TRANSLATE_RATE_LIMIT_PER_MIN) || 40);

export default async function handler(req, res) {
  if (!originAllowed(req, 'AI_ALLOWED_ORIGINS')) return fail(res, 403, 'origin-not-allowed', 'This origin is not allowed.');
  if (req.method === 'GET') return send(res, 200, { ok: true, configured: true, languages: LANGUAGES.length, providers: translatorStatus() });
  if (req.method !== 'POST') return fail(res, 405, 'method-not-allowed', 'Use POST.', { Allow: 'GET, POST' });
  if (rateLimited(clientIp(req))) return fail(res, 429, 'rate-limited', 'Too many requests. Wait a minute and try again.', { 'Retry-After': '60' });

  let body;
  try { body = await readJson(req); } catch (e) {
    return fail(res, e && e.tooLarge ? 413 : 400, 'bad-request', 'The request body is not valid JSON.');
  }
  if (!body || typeof body !== 'object') return fail(res, 400, 'bad-request', 'Missing request body.');

  const text = typeof body.text === 'string' ? body.text.replace(/\s+/g, ' ').trim() : '';
  if (!text) return fail(res, 400, 'empty', 'Type a word or sentence first.');
  if (text.length > MAX_TRANSLATE_CHARS) return fail(res, 400, 'too-long', `Please keep it under ${MAX_TRANSLATE_CHARS} characters.`);

  const wanted = Array.isArray(body.to) ? body.to : [body.to];
  const targets = [...new Set(wanted.filter((c) => typeof c === 'string' && isSupportedLanguage(c)))].slice(0, 40);
  if (!targets.length) return fail(res, 400, 'bad-request', 'Pick at least one language.');
  const from = typeof body.from === 'string' && (body.from === 'auto' || isSupportedLanguage(body.from)) ? body.from : 'auto';

  const settled = await pool(targets, 5, async (code) => {
    const out = await translateOne(text, code, from);
    return { code, out };
  });

  let detected = '';
  const results = settled.map((s, i) => {
    const code = targets[i];
    const lang = getLanguage(code);
    if (!s.ok) return { code, name: lang.name, native: lang.native, error: 'unavailable' };
    const { out } = s.value;
    if (out.detected && !detected) detected = out.detected;
    return { code, name: lang.name, native: lang.native, text: out.text, translit: out.translit || '', provider: out.provider };
  });

  if (results.every((r) => r.error)) {
    return fail(res, 502, 'upstream', 'The free translation services could not be reached. Check your internet connection and try again.');
  }
  return send(res, 200, { ok: true, from: detected || (from === 'auto' ? '' : from), results });
}
