// New feature: a tiny local "progress" tracker — a daily practice streak and
// simple counters. Pure localStorage, no backend, no account. It never blocks
// anything: if storage is unavailable it just quietly no-ops.
const KEY = 'cv_stats_v1';

const DEFAULTS = {
  streak: 0, lastDay: null, turns: 0, sentencesRead: 0, bestScore: 0,
  // New feature: per-word hit/miss counts, built up from every scored mode
  // (Read paragraphs, Word practice, Tongue twisters, 60s sprint), so the
  // Weak words mode can surface exactly the words you actually struggle with.
  weakWords: {},
  // New feature: best word-count from the 60s sprint.
  bestSprint: 0,
};

function todayStr(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

function yesterdayStr() {
  return todayStr(new Date(Date.now() - 24 * 60 * 60 * 1000));
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

function save(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable (private mode etc.) — stats just won't persist */
  }
}

export function getStats() {
  return load();
}

// Call once when the app opens. Bumps the streak if today hasn't been
// counted yet (continues the streak if the last visit was yesterday,
// otherwise restarts it at 1).
export function touchSession() {
  const s = load();
  const t = todayStr();
  if (s.lastDay !== t) {
    s.streak = s.lastDay === yesterdayStr() ? s.streak + 1 : 1;
    s.lastDay = t;
    save(s);
  }
  return s;
}

export function recordTurn() {
  const s = load();
  s.turns += 1;
  save(s);
  return s;
}

export function recordReadScore(accuracy) {
  const s = load();
  s.sentencesRead += 1;
  if (accuracy > s.bestScore) s.bestScore = accuracy;
  save(s);
  return s;
}

// New feature: call this with every word you were scored on (ok = whether
// you got it right) from any mode. Words you keep missing bubble up in the
// Weak words tab; words you start getting right naturally fall back down
// since their miss-rate drops as "seen" grows.
export function recordWordResult(word, ok) {
  const w = (word || '').toLowerCase().trim();
  if (!w) return load();
  const s = load();
  const cur = s.weakWords[w] || { seen: 0, miss: 0 };
  cur.seen += 1;
  if (!ok) cur.miss += 1;
  s.weakWords[w] = cur;
  save(s);
  return s;
}

// Words with at least one miss, worst first.
export function getWeakWords(limit = 12) {
  const s = load();
  return Object.entries(s.weakWords)
    .map(([word, v]) => ({ word, seen: v.seen, miss: v.miss, rate: v.seen ? v.miss / v.seen : 0 }))
    .filter((w) => w.miss > 0)
    .sort((a, b) => b.miss - a.miss || b.rate - a.rate)
    .slice(0, limit);
}

// "I know this now" — drop a word from the weak list entirely.
export function clearWeakWord(word) {
  const s = load();
  delete s.weakWords[(word || '').toLowerCase().trim()];
  save(s);
  return s;
}

export function recordSprintScore(count) {
  const s = load();
  if (count > s.bestSprint) s.bestSprint = count;
  save(s);
  return s;
}
