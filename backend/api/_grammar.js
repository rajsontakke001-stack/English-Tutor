// Grammar checking for the tutor.
//   1. LanguageTool public API (free, no key, real grammar engine) – https://api.languagetool.org
//      Set LANGUAGETOOL_URL to point at your own LanguageTool server for unlimited use.
//   2. Built-in rule list, used when LanguageTool is unreachable or rate-limited.
// Speech recognition returns lowercase text with no punctuation, so capitalisation and
// punctuation "mistakes" are ignored on purpose – only real grammar / word-choice errors count.
import { fetchT } from './_util.js';

const LT_URL = () => process.env.LANGUAGETOOL_URL || 'https://api.languagetool.org/v2/check';
const IGNORE_CATEGORIES = new Set(['TYPOGRAPHY', 'PUNCTUATION', 'CASING', 'STYLE', 'WHITESPACE']);
const IGNORE_RULES = /^(UPPERCASE_SENTENCE_START|I_LOWERCASE|COMMA_|EN_QUOTES|WHITESPACE_RULE|PUNCTUATION_|SENTENCE_WHITESPACE|DOUBLE_PUNCTUATION|MISSING_COMMA|ENGLISH_WORD_REPEAT_BEGINNING_RULE)/;
const state = { fails: 0, until: 0 };

export function grammarStatus() {
  return { languagetool: { cooling: state.until > Date.now() } };
}

const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

/** Apply LanguageTool matches (right to left) to build the corrected sentence. */
export function applyMatches(text, matches) {
  let out = text;
  const usable = matches
    .filter((m) => m.replacements && m.replacements[0] && typeof m.replacements[0].value === 'string')
    .sort((a, b) => b.offset - a.offset);
  let lastStart = Infinity;
  for (const m of usable) {
    if (m.offset + m.length > lastStart) continue; // overlapping suggestion: keep the later one only
    out = out.slice(0, m.offset) + m.replacements[0].value + out.slice(m.offset + m.length);
    lastStart = m.offset;
  }
  return out;
}

async function viaLanguageTool(text) {
  const body = new URLSearchParams({ text, language: 'en-US', level: 'default' });
  const res = await fetchT(LT_URL(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
  }, 6000);
  if (!res.ok) throw new Error(`languagetool ${res.status}`);
  const data = await res.json();
  const matches = (Array.isArray(data.matches) ? data.matches : []).filter((m) => {
    const cat = m.rule && m.rule.category && m.rule.category.id;
    const id = (m.rule && m.rule.id) || '';
    return !IGNORE_CATEGORIES.has(cat) && !IGNORE_RULES.test(id) && m.replacements && m.replacements.length;
  });
  if (!matches.length) return null;
  const corrected = applyMatches(text, matches);
  if (!corrected || corrected.trim().toLowerCase() === text.trim().toLowerCase()) return null;
  const first = matches.slice().sort((a, b) => a.offset - b.offset)[0];
  const why = (first.shortMessage && first.shortMessage.length > 3 ? first.shortMessage : first.message) || 'Check this part.';
  return {
    original: cut(text, 220),
    corrected: cut(corrected, 220),
    explanation: cut(why.replace(/\s+/g, ' '), 140),
    source: 'languagetool',
  };
}

// ---- built-in rules (offline fallback) ---------------------------------------------
const RULES = [
  [/\bi am agree\b/i, 'I agree', "Don't use 'am' with 'agree' — just say 'I agree'."],
  [/\b(he|she|it) don't\b/i, (m) => `${m[1]} doesn't`, "Use 'doesn't' with he / she / it."],
  [/\bmuch (people|friends|students|books|things)\b/i, (m) => `many ${m[1]}`, "Use 'many' with things you can count."],
  [/\bi didn't went\b/i, "I didn't go", "After 'didn't', use the base form: 'go'."],
  [/\b(did|didn't|don't|doesn't|can|will|should|must) (went|ate|saw|took|came|gave|made)\b/i, (m) => `${m[1]} ${{ went: 'go', ate: 'eat', saw: 'see', took: 'take', came: 'come', gave: 'give', made: 'make' }[m[2].toLowerCase()]}`, 'After this helper word, use the base form of the verb.'],
  [/\bi has\b/i, 'I have', "Use 'have' with 'I'."],
  [/\b(he|she|it) dont\b/i, (m) => `${m[1]} doesn't`, "Use 'doesn't' with he / she / it."],
  [/\b(i|you|we|they) dont\b/i, (m) => `${m[1]} don't`, "Write \"don't\" with an apostrophe."],
  [/\b(you|we|they) has\b/i, (m) => `${m[1]} have`, "Use 'have' with you / we / they."],
  [/\b(he|she|it) have\b/i, (m) => `${m[1]} has`, "Use 'has' with he / she / it."],
  [/\bi (is|are)\b/i, 'I am', "Use 'am' with 'I'."],
  [/\b(he|she|it) (are|am)\b/i, (m) => `${m[1]} is`, "Use 'is' with he / she / it."],
  [/\b(you|we|they) (is|am)\b/i, (m) => `${m[1]} are`, "Use 'are' with you / we / they."],
  [/\bcan able to\b/i, 'can', "'Can' already means able to."],
  [/\bvery much good\b/i, 'very good', "Just say 'very good'."],
  [/\bdiscuss about\b/i, 'discuss', "'Discuss' doesn't need 'about'."],
  [/\breturn back\b/i, 'return', "'Return' already means going back."],
  [/\badvices\b/i, 'advice', "'Advice' has no plural."],
  [/\binformations\b/i, 'information', "'Information' has no plural."],
  [/\bfurnitures\b/i, 'furniture', "'Furniture' has no plural."],
  [/\bi am having (\d+) years\b/i, (m) => `I am ${m[1]} years old`, "Say 'I am __ years old'."],
  [/\bsince (\d+) (years|months|days|hours)\b/i, (m) => `for ${m[1]} ${m[2]}`, "Use 'for' with a length of time; 'since' with a starting point."],
  [/\bmore better\b/i, 'better', "'Better' already means 'more good'."],
  [/\bmore easier\b/i, 'easier', "Don't use 'more' with 'easier'."],
  [/\bi am knowing\b/i, 'I know', "'Know' is not used in the continuous form."],
  [/\bmy self\b/i, 'myself', "Write 'myself' as one word."],
  [/\bi (am )?agree with you too\b/i, 'I agree with you', "Just say 'I agree with you'."],
  [/\bwhat is your good name\b/i, 'What is your name?', "Just say 'What is your name?'."],
  [/\bi want that you\b/i, 'I want you to', "Say 'I want you to…'."],
  [/\b(a) (hour|honest|honor)\b/i, (m) => `an ${m[2]}`, "Use 'an' before a vowel sound."],
  [/\b(an) (university|European|useful|one)\b/i, (m) => `a ${m[2]}`, "Use 'a' before a consonant sound."],
  [/\bdoes (he|she|it) (\w+)s\b/i, (m) => `does ${m[1]} ${m[2]}`, "After 'does', use the base form of the verb."],
  [/\byesterday i (go|come|eat|see|meet)\b/i, (m) => `yesterday I ${{ go: 'went', come: 'came', eat: 'ate', see: 'saw', meet: 'met' }[m[1].toLowerCase()]}`, "Use the past tense with 'yesterday'."],
];

export function localGrammar(text) {
  let corrected = text;
  let why = '';
  for (const [pattern, fix, note] of RULES) {
    const m = corrected.match(pattern);
    if (!m) continue;
    const replacement = typeof fix === 'function' ? fix(m) : fix;
    const next = corrected.replace(pattern, replacement);
    if (next.toLowerCase() === corrected.toLowerCase()) continue;
    corrected = next;
    if (!why) why = note;
  }
  if (!why) return null;
  return { original: cut(text, 220), corrected: cut(corrected, 220), explanation: why, source: 'local' };
}

/** { original, corrected, explanation, source } when something is wrong, otherwise null. Never throws. */
export async function checkGrammar(text) {
  const clean = String(text || '').trim();
  if (clean.length < 3) return null;
  if (state.until <= Date.now()) {
    try {
      const out = await viaLanguageTool(clean);
      state.fails = 0;
      if (out) return out;
      return localGrammar(clean); // LanguageTool found nothing: the local list still catches a few learner habits
    } catch {
      state.fails += 1;
      if (state.fails >= 2) state.until = Date.now() + 45000;
    }
  }
  return localGrammar(clean);
}
