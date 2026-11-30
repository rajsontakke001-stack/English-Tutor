// Free text-to-speech proxy (no key): Google Translate's public voice, via your own server.
//   GET /api/tts?text=Good%20morning&lang=en&tld=co.in  -> audio/mpeg
//   lang = language code of the voice (hi, mr, en, ...),  tld = accent for English:
//   com (US) · co.uk (UK) · com.au (Australian) · co.in (Indian) · ca · ie · co.za
// Text is limited to 200 characters per request – the browser splits longer text.
import { ALL_TTS_CODES, TTS_DOMAINS } from '../../shared/languages.js';
import { send, fail, clientIp, makeRateLimiter, originAllowed, fetchT, lru, queryOf } from './_util.js';

const MAX_CHARS = 200;
const cache = lru(150);
const rateLimited = makeRateLimiter(() => Number(process.env.TTS_RATE_LIMIT_PER_MIN) || 90);

export default async function handler(req, res) {
  if (!originAllowed(req, 'TTS_ALLOWED_ORIGINS')) return fail(res, 403, 'origin-not-allowed', 'This origin is not allowed to use the voice service.');
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'method-not-allowed', 'Use GET.', { Allow: 'GET, HEAD' });

  const q = queryOf(req);
  if (!q.has('text')) {
    return send(res, 200, { ok: true, configured: true, provider: 'google-translate-tts', languages: ALL_TTS_CODES, accents: TTS_DOMAINS });
  }
  if (rateLimited(clientIp(req))) return fail(res, 429, 'rate-limited', 'Too many voice requests. Wait a minute and retry.', { 'Retry-After': '60' });

  const text = (q.get('text') || '').replace(/\s+/g, ' ').trim();
  if (!text) return fail(res, 400, 'bad-request', 'No text to speak.');
  if (text.length > MAX_CHARS) return fail(res, 413, 'text-too-long', `Text is over ${MAX_CHARS} characters.`);
  const lang = q.get('lang') || 'en';
  if (!ALL_TTS_CODES.includes(lang)) return fail(res, 400, 'language-not-supported', 'There is no free server voice for this language.');
  const tld = TTS_DOMAINS.includes(q.get('tld')) ? q.get('tld') : 'com';

  const key = `${tld}|${lang}|${text}`;
  let audio = cache.get(key);
  if (!audio) {
    const url = `https://translate.google.${tld}/translate_tts?ie=UTF-8&client=tw-ob&total=1&idx=0&textlen=${text.length}`
      + `&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(text)}`;
    let upstream;
    try {
      upstream = await fetchT(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
          Referer: 'https://translate.google.com/',
        },
      }, 12000);
    } catch (e) {
      const timeout = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
      return fail(res, timeout ? 504 : 502, 'upstream', 'Could not reach the voice service.');
    }
    if (upstream.status === 429) return fail(res, 429, 'quota', 'The free voice service is busy. Retry in a minute.', { 'Retry-After': '60' });
    const type = upstream.headers.get('content-type') || '';
    if (!upstream.ok || !/audio|octet-stream/i.test(type)) return fail(res, 502, 'upstream', 'The voice service did not return audio.');
    audio = Buffer.from(await upstream.arrayBuffer());
    if (audio.length < 200) return fail(res, 502, 'empty-audio', 'No audio came back. Retry.');
    cache.set(key, audio);
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Content-Length', String(audio.length));
  res.setHeader('Cache-Control', 'public, max-age=604800');
  if (req.method === 'HEAD') return res.end();
  res.end(audio);
}
