// Client for the free AI tutor backend (POST /api/chat, see api/chat.js).
// No key, nothing to configure: the server combines free AI models, LanguageTool grammar
// checking and the free translator. If the backend can't be reached at all (for example the
// app is on plain static hosting), the caller falls back to the offline Practice Mode.
const ENDPOINT = '/api/chat';
const TIMEOUT_MS = 30000;

const MESSAGES = {
  offline: "You're offline. Check your internet connection.",
  network: "Couldn't reach the tutor backend. Start the app with npm run dev (or npm start).",
  timeout: 'The tutor took too long to answer. Please try again.',
  'rate-limited': 'Too many messages in a minute. Wait a little and try again.',
  'too-long': 'That is a bit long. Try a shorter message.',
  empty: 'Say or type something first.',
  server: 'The tutor server had a problem. Please try again.',
};

export class TutorError extends Error {
  constructor(code, serverMessage) {
    super(MESSAGES[code] || serverMessage || 'Something went wrong. Please try again.');
    this.name = 'TutorError';
    this.code = code;
  }
}

/** Ask the tutor. Resolves { reply, hasError, original, corrected, explanation, note, source }. */
export async function callTutor({ text, history = [], scenario = 'free', signal }) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new TutorError('offline');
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
        body: JSON.stringify({ text, history, scenario }),
        signal: timeout.signal,
      });
    } catch (e) {
      if (signal && signal.aborted) throw e;
      if (e && e.name === 'AbortError') throw new TutorError('timeout');
      throw new TutorError('network');
    }
    let data = null;
    try { data = await res.json(); } catch { /* an HTML page: there is no backend */ }
    if (!data) throw new TutorError('network');
    if (!res.ok || data.error) {
      const err = data.error || {};
      throw new TutorError(err.code || 'server', err.message);
    }
    return {
      reply: data.reply || "Tell me more about that.",
      hasError: !!data.hasError,
      original: data.original ?? null,
      corrected: data.corrected ?? null,
      explanation: data.explanation ?? null,
      note: data.note ?? null,
      source: data.source || 'ai',
    };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

/** 'ready' | 'unreachable' — does not call any AI model. */
export async function checkTutorService() {
  try {
    const res = await fetch(ENDPOINT, { method: 'GET' });
    const data = await res.json();
    return data && data.ok ? 'ready' : 'unreachable';
  } catch {
    return 'unreachable';
  }
}

/** Human-friendly name of whatever produced the reply. */
export function sourceLabel(source) {
  switch (source) {
    case 'ollama': return 'your own AI (Ollama)';
    case 'custom': return 'your AI endpoint';
    case 'pollinations': return 'free AI (Pollinations)';
    case 'ovh': return 'free AI (OVHcloud)';
    case 'translator': return 'free translator';
    case 'local': return 'scripted replies (free AI is busy)';
    default: return 'free AI';
  }
}
