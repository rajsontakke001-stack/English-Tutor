// Offline "Practice Mode" brain: scenario scripts, a pattern-matched
// mistake bank, and a Hindi glossary lookup. This is a rule-based
// simulation, NOT real AI — it recognizes a fixed list of patterns and
// cannot understand free-form English the way a language model can.
// It is only the OFFLINE fallback: with the backend running (npm run dev / npm start) the tutor
// uses the free AI + LanguageTool in api/chat.js instead.
import { HINDI_GLOSSARY } from '../data/hindiGlossary';

const CORRECTIONS = [
  { pattern: /\bi am agree\b/i, fix: 'I agree', note: "Don't use 'am' with 'agree' — just say 'I agree'." },
  { pattern: /\bhe don't\b/i, fix: "he doesn't", note: "Use 'doesn't' with he / she / it." },
  { pattern: /\bshe don't\b/i, fix: "she doesn't", note: "Use 'doesn't' with he / she / it." },
  { pattern: /\bmuch people\b/i, fix: 'many people', note: "Use 'many' for countable nouns like people." },
  { pattern: /\bi didn't went\b/i, fix: "I didn't go", note: "After 'didn't', use the base form: 'go'." },
  { pattern: /\bi has\b/i, fix: 'I have', note: "Use 'have' with 'I'." },
  { pattern: /\bcan able to\b/i, fix: 'can', note: "'Can' already means able to — drop 'able to'." },
  { pattern: /\bvery much good\b/i, fix: 'very good', note: "Just say 'very good' — no need for 'much'." },
  { pattern: /\bdiscuss about\b/i, fix: 'discuss', note: "'Discuss' doesn't need 'about' after it." },
  { pattern: /\breturn back\b/i, fix: 'return', note: "'Return' already means going back." },
  { pattern: /\badvices\b/i, fix: 'advice', note: "'Advice' has no plural — just say 'advice'." },
  { pattern: /\binformations\b/i, fix: 'information', note: "'Information' has no plural form." },
  { pattern: /\bi am having \d+ years\b/i, fix: 'I am ___ years old', note: "Use 'I am __ years old', not 'having years'." },
  { pattern: /\bsince (\d+ )?(years|months)\b/i, fix: 'for __ years/months', note: "Use 'for' with a length of time, 'since' with a starting point." },
];

function findCorrections(text) {
  for (const rule of CORRECTIONS) {
    const m = text.match(rule.pattern);
    if (m) return { original: m[0], corrected: rule.fix, explanation: rule.note };
  }
  return null;
}

function tryHindiLookup(text) {
  const patterns = [
    /what does ['"]?([a-zA-Z ]+?)['"]? mean(?:s)? in hindi/i,
    /meaning of ['"]?([a-zA-Z ]+?)['"]? in hindi/i,
    /hindi meaning of ['"]?([a-zA-Z ]+)/i,
    /([a-zA-Z]+) ka matlab/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) {
      const word = m[1].trim().toLowerCase();
      const found = HINDI_GLOSSARY[word];
      return found
        ? `"${word}" means ${found} in Hindi.`
        : `I don't have "${word}" in my Practice Mode dictionary yet — start the app with the backend to ask about any word.`;
    }
  }
  return null;
}

const SCENARIOS = {
  free: {
    label: 'Free chat',
    opener: "Hi! I'm glad you're here. What's something interesting that happened to you this week?",
    follow: [
      "That's interesting — why do you think that happened?",
      'How did that make you feel?',
      'What would you do differently next time?',
      'Tell me more about that.',
      'What do you usually do in your free time?',
    ],
  },
  interview: {
    label: 'Job interview',
    opener: 'Thanks for coming in today. Can you tell me a little about yourself?',
    follow: [
      'What would you say is your biggest strength?',
      'Why do you want to work with us?',
      'Tell me about a challenge you faced at work.',
      'Where do you see yourself in five years?',
      'Do you have any questions for me?',
    ],
  },
  smalltalk: {
    label: 'Small talk',
    opener: "Hey, I don't think we've met — what brings you here today?",
    follow: [
      'So what do you do for work?',
      'Have you been here before?',
      'What do you like to do on weekends?',
      "How's your day going so far?",
    ],
  },
  restaurant: {
    label: 'Ordering food',
    opener: 'Welcome in! Can I start you off with something to drink?',
    follow: [
      'Great choice. Are you ready to order, or do you need a few more minutes?',
      'Would you like any sides with that?',
      'Any allergies I should know about?',
      'Can I get you anything else?',
    ],
  },
  travel: {
    label: 'At the airport',
    opener: 'Good morning! Can I see your passport and booking confirmation, please?',
    follow: [
      'Do you have any bags to check in?',
      'Would you prefer a window or an aisle seat?',
      'Your gate closes in forty minutes — do you have any other questions?',
    ],
  },
};

const askedCount = {};

export function listScenarios() {
  return Object.entries(SCENARIOS).map(([key, v]) => ({ key, label: v.label }));
}
export function getScenario(key) {
  return SCENARIOS[key] || SCENARIOS.free;
}
export function resetScenario(key) {
  askedCount[key] = 0;
}

// Returns the same shape as the backend tutor (see aiEngine.js) so the
// chat UI can render either source identically.
export function practiceReply(scenarioKey, userText) {
  const hindi = tryHindiLookup(userText);
  const sc = getScenario(scenarioKey);
  const n = askedCount[scenarioKey] || 0;
  const reply = sc.follow[n % sc.follow.length];
  askedCount[scenarioKey] = n + 1;

  if (hindi) {
    return { reply: "Good question! Keep going — tell me more.", hasError: false, original: null, corrected: null, explanation: null, hindi };
  }
  const corr = findCorrections(userText);
  if (corr) {
    return { reply, hasError: true, original: corr.original, corrected: corr.corrected, explanation: corr.explanation, hindi: null };
  }
  return { reply, hasError: false, original: null, corrected: null, explanation: null, hindi: null };
}

// Reading-practice scorer, used by ReadMode.
export function scoreReading(target, spoken) {
  const clean = (s) =>
    s.toLowerCase().replace(/[^a-z0-9' ]/g, '').split(/\s+/).filter(Boolean);
  const t = clean(target);
  const s = clean(spoken);
  let matched = 0;
  const pool = [...s]; // each spoken word can only match once (so repeated words count properly)
  const words = t.map((word) => {
    const at = pool.indexOf(word);
    const ok = at !== -1;
    if (ok) { matched += 1; pool.splice(at, 1); }
    return { word, ok };
  });
  const accuracy = t.length ? Math.round((matched / t.length) * 100) : 0;
  return { accuracy, words };
}
