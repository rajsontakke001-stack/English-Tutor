// AI speaking-partner backend.
//   POST /api/chat  { text, history?: [{role:'user'|'assistant', content}], scenario? }
//   -> { ok, reply, hasError, original, corrected, explanation, note, source }
// Free, no API key:
//   * the conversation reply comes from the free LLM chain in _llm.js (own PC / free endpoints),
//   * the grammar correction comes from LanguageTool (+ built-in rules) in _grammar.js,
//   * "what does X mean in Marathi?" is answered by the translator, not by the model,
//   * if every free model is unreachable, a scripted reply keeps the conversation going.
import { LANGUAGES } from '../../shared/languages.js';
import { send, fail, readJson, clientIp, makeRateLimiter, originAllowed } from './_util.js';
import { chat } from './_llm.js';
import { checkGrammar } from './_grammar.js';
import { translateOne } from './_translate.js';
import { getScenario } from './_scenarios.js';

const rateLimited = makeRateLimiter(() => Number(process.env.AI_RATE_LIMIT_PER_MIN) || 40);
const MAX_TEXT = 500;

function systemPrompt(sc) {
  return [
    `You are Chalk, ${sc.role}. You are talking out loud with a beginner English learner from India who speaks Hindi or Marathi.`,
    'Rules:',
    '- Answer in 1 to 3 SHORT sentences of simple, natural spoken English (about 40 words at most).',
    '- Actually respond to what the learner said, then (when it fits) end with ONE easy follow-up question.',
    '- Stay in your role. Be warm and encouraging.',
    '- Plain text only: no markdown, no emojis, no lists, no stage directions, no quotation marks around your whole answer.',
    "- Do NOT point out grammar mistakes in your answer; they are corrected separately. Just answer naturally.",
    '- If the learner writes Hindi, Marathi or Hinglish, understand it and reply in simple English.',
  ].join('\n');
}

export function tidyReply(raw) {
  let t = String(raw || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_#>`~]+/g, '')
    .replace(/^\s*(chalk|tutor|assistant|ai)\s*:\s*/i, '')
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (/^".*"$/.test(t)) t = t.slice(1, -1).trim();
  const sentences = t.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [t];
  t = sentences.slice(0, 3).join('').trim();
  if (t.length > 360) t = t.slice(0, 357).replace(/\s+\S*$/, '') + '…';
  return t;
}

// ---- "what does X mean in Marathi?" ------------------------------------------------
const LANG_ALIASES = { hinglish: 'hi', 'हिंदी': 'hi', 'मराठी': 'mr' };
function langFromWord(w) {
  const k = String(w || '').toLowerCase();
  if (LANG_ALIASES[k]) return LANG_ALIASES[k];
  const hit = LANGUAGES.find((l) => l.name.toLowerCase() === k || l.native.toLowerCase() === k || l.code === k);
  return hit ? hit.code : null;
}
export function detectTranslateIntent(text) {
  const patterns = [
    /what (?:does|do) ['"“]?(.+?)['"”]? mean(?:s)?(?: in)? ([\p{L}]+)/iu,
    /(?:the )?meaning of ['"“]?(.+?)['"”]? in ([\p{L}]+)/iu,
    /(?:translate|say) ['"“]?(.+?)['"”]? (?:in|to|into) ([\p{L}]+)/iu,
    /how (?:do you|to|can i) say ['"“]?(.+?)['"”]? in ([\p{L}]+)/iu,
    /([\p{L} ]{1,40}?) ka matlab(?: kya hai)?/iu,
    /([\p{L} ]{1,40}?) ka (?:hindi|marathi) (?:matlab|meaning)/iu,
  ];
  for (let i = 0; i < patterns.length; i += 1) {
    const m = text.match(patterns[i]);
    if (!m) continue;
    const word = m[1].trim();
    if (!word || word.split(/\s+/).length > 8) continue;
    const code = i >= 4 ? (/marathi/i.test(text) ? 'mr' : 'hi') : langFromWord(m[2]);
    if (code && code !== 'en') return { word, code };
  }
  return null;
}

// ---- offline fallback reply ----------------------------------------------------------
export function localReply(scenarioKey, history) {
  const sc = getScenario(scenarioKey);
  const turns = history.filter((h) => h.role === 'user').length;
  return sc.follow[turns % sc.follow.length];
}

function cleanHistory(h) {
  if (!Array.isArray(h)) return [];
  return h
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-8)
    .map((m) => ({ role: m.role, content: m.content.replace(/\s+/g, ' ').trim().slice(0, 600) }));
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
  if (!text) return fail(res, 400, 'empty', 'Say or type something first.');
  if (text.length > MAX_TEXT) return fail(res, 400, 'too-long', `Please keep it under ${MAX_TEXT} characters.`);

  const history = cleanHistory(body.history);
  const sc = getScenario(body.scenario);

  // 1) The learner asked for a translation: answer it directly and reliably.
  const intent = detectTranslateIntent(text);
  const grammarP = checkGrammar(text);
  if (intent) {
    try {
      const [tr, g] = await Promise.all([translateOne(intent.word, intent.code, 'en'), grammarP]);
      const lang = LANGUAGES.find((l) => l.code === intent.code);
      const say = tr.translit ? `"${intent.word}" in ${lang.name} sounds like "${tr.translit}".` : `Here is "${intent.word}" in ${lang.name}.`;
      return send(res, 200, {
        ok: true,
        reply: `${say} Can you use "${intent.word}" in a full English sentence?`,
        hasError: Boolean(g), original: g ? g.original : null, corrected: g ? g.corrected : null, explanation: g ? g.explanation : null,
        note: { label: lang.name, text: tr.text, translit: tr.translit || '' },
        source: 'translator',
      });
    } catch { /* translator down: let the tutor answer normally */ }
  }

  // 2) Normal conversation: model reply + grammar check, in parallel.
  const messages = [...history, { role: 'user', content: text }];
  const [llm, grammar] = await Promise.allSettled([
    chat({ system: systemPrompt(sc), messages, maxTokens: 160, temperature: 0.7 }),
    grammarP,
  ]);

  let reply = '';
  let source = 'local';
  if (llm.status === 'fulfilled') {
    reply = tidyReply(llm.value.text);
    if (reply) source = llm.value.provider;
  }
  if (!reply) reply = localReply(body.scenario, [...history, { role: 'user', content: text }]);

  const g = grammar.status === 'fulfilled' ? grammar.value : null;
  return send(res, 200, {
    ok: true,
    reply,
    hasError: Boolean(g),
    original: g ? g.original : null,
    corrected: g ? g.corrected : null,
    explanation: g ? g.explanation : null,
    note: null,
    source,
  });
}
