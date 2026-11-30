// Shared text helpers for scoring/highlighting spoken words against a target.
// Pulled out of ReadMode so Word practice, Tongue twisters, Weak words and
// the 60s sprint can all reuse the exact same matching behaviour.

export const clean = (s) => s.toLowerCase().replace(/[^a-z0-9' ]/g, '').split(/\s+/).filter(Boolean);

// As you speak, work out how far through the sentence you've got (so the words
// light up live). Greedy walk with a small look-ahead so one skipped word
// doesn't freeze the highlight.
export function progressThrough(targetTokens, spokenText) {
  const spoken = clean(spokenText);
  let p = 0;
  for (const w of spoken) {
    for (let look = 0; look <= 2 && p + look < targetTokens.length; look++) {
      if (targetTokens[p + look] === w) { p = p + look + 1; break; }
    }
  }
  return p;
}

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
    }
  }
  return dp[m][n];
}

// 0..100 closeness between a single target word and the best-matching token
// the listener heard — so "comfterble" still scores reasonably against
// "comfortable" instead of a hard 0/100 exact-match.
export function wordAccuracy(target, spokenText) {
  const t = target.toLowerCase();
  const tokens = clean(spokenText);
  if (!tokens.length) return 0;
  let best = 0;
  for (const tok of tokens) {
    const dist = levenshtein(t, tok);
    const sim = Math.round((1 - dist / Math.max(t.length, tok.length)) * 100);
    if (sim > best) best = sim;
  }
  return Math.max(0, best);
}
