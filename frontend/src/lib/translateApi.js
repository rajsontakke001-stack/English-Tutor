// Browser client for POST /api/translate (see api/translate.js). Free, no key.
const ENDPOINT = '/api/translate';
const TIMEOUT_MS = 40000;

const MESSAGES = {
  empty: 'Type a word or sentence first.',
  pick: 'Pick at least one language.',
  offline: "You're offline. Check your internet connection and try again.",
  network: "Couldn't reach the backend. Make sure the app is running with npm run dev (or npm start).",
  timeout: 'The translation took too long. Please try again.',
  'rate-limited': 'Too many requests right now. Wait a moment and try again.',
  'too-long': 'That is too long. Please keep it shorter.',
  upstream: 'The free translation services could not be reached. Check your internet connection and try again.',
  'bad-request': 'That input could not be used. Try different words.',
};

export class TranslateError extends Error {
  constructor(code, serverMessage) {
    super(MESSAGES[code] || serverMessage || 'Something went wrong. Please try again.');
    this.name = 'TranslateError';
    this.code = code;
  }
}

/** translateText({ text, to: ['hi','mr'], from?: 'auto', signal }) -> { from, results: [...] } */
export async function translateText({ text, to, from = 'auto', signal }) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new TranslateError('offline');
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
  const onAbort = () => timeout.abort();
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  try {
    let res;
    try {
      res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, to, from }),
        signal: timeout.signal,
      });
    } catch (e) {
      if (signal && signal.aborted) throw e;
      if (e && e.name === 'AbortError') throw new TranslateError('timeout');
      throw new TranslateError('network');
    }
    let data = null;
    try { data = await res.json(); } catch { /* HTML page: no backend */ }
    if (!data) throw new TranslateError('network');
    if (!res.ok || data.error) {
      const err = data.error || {};
      throw new TranslateError(err.code || 'upstream', err.message);
    }
    return { from: data.from || '', results: Array.isArray(data.results) ? data.results : [] };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}
