// Browser client for POST /api/meaning (see api/meaning.js). Free backend, no key anywhere.
const ENDPOINT = '/api/meaning';
const TIMEOUT_MS = 35000;

const MESSAGES = {
  empty: 'Type a word or sentence first.',
  offline: "You're offline. Check your internet connection and try again.",
  network: "Couldn't reach the backend. Make sure the app is running with npm run dev (or npm start) and that you're online.",
  timeout: 'The AI took too long to answer. Please try again.',
  'rate-limited': 'Too many requests right now. Wait a moment and try again.',
  upstream: 'The free translation services could not be reached. Check your internet connection and try again.',
  'bad-response': 'The AI sent back something unreadable. Please try again.',
  'too-long': 'That is too long. Please keep it shorter.',
  'bad-request': 'That input could not be used. Try a different word or sentence.',
};

export class MeaningError extends Error {
  constructor(code, serverMessage) {
    super(MESSAGES[code] || serverMessage || 'Something went wrong. Please try again.');
    this.name = 'MeaningError';
    this.code = code;
  }
}

/** Ask the AI to explain `text` in `language` (a code from languages.js). Returns the lesson object. */
export async function fetchMeaning({ text, language, signal }) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new MeaningError('offline');

  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
  const onAbort = () => timeout.abort();
  if (signal) {
    if (signal.aborted) timeout.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    let res;
    try {
      res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language }),
        signal: timeout.signal,
      });
    } catch (e) {
      if (signal && signal.aborted) throw e; // the caller cancelled on purpose
      if (e && e.name === 'AbortError') throw new MeaningError('timeout');
      throw new MeaningError(navigator.onLine === false ? 'offline' : 'network');
    }

    let data = null;
    try {
      data = await res.json();
    } catch {
      /* not JSON: the dev server returned an HTML page, i.e. there is no /api/meaning */
    }
    if (!res.ok || !data || data.error) {
      if (!data) throw new MeaningError('network');
      const err = data.error || {};
      throw new MeaningError(err.code || 'upstream', err.message);
    }
    if (!data.lesson) throw new MeaningError('bad-response');
    return data.lesson;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

/** 'configured' | 'unreachable' — only asks the backend if it is there; free and instant. */
export async function checkMeaningService() {
  try {
    const res = await fetch(ENDPOINT, { method: 'GET' });
    const data = await res.json();
    if (data && data.ok) return data.configured ? 'configured' : 'not-configured';
    return 'unreachable';
  } catch {
    return 'unreachable';
  }
}
