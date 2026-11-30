// Small helpers shared by serverless functions. The leading underscore keeps Vercel
// from exposing this file as an endpoint of its own.
const MAX_BODY_BYTES = 20 * 1024;

export function send(res, status, body, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

export const fail = (res, status, code, message, extra) =>
  send(res, status, { error: { code, message } }, extra);

export async function readJson(req) {
  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body)) return JSON.parse(req.body.toString('utf8'));
    if (typeof req.body === 'string') return JSON.parse(req.body);
    return req.body; // already parsed (Vercel)
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error('too-large'), { tooLarge: true });
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null');
}

export function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  return (typeof fwd === 'string' ? fwd.split(',')[0].trim() : '') || req.socket?.remoteAddress || 'unknown';
}

/** Best-effort per-instance sliding-window limiter. The real cap is your Anthropic spend limit. */
export function makeRateLimiter(getLimit) {
  const hits = new Map(); // ip -> number[]
  return (ip) => {
    const limit = Math.max(1, getLimit());
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter((t) => now - t < 60000);
    recent.push(now);
    hits.set(ip, recent);
    if (hits.size > 5000) {
      for (const [k, v] of hits) if (!v.some((t) => now - t < 60000)) hits.delete(k);
    }
    return recent.length > limit;
  };
}

export function originAllowed(req, listVar) {
  const allowed = (process.env[listVar] || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!allowed.length) return true; // not configured -> same-origin use only (no CORS headers are sent)
  const origin = req.headers.origin;
  return !origin || allowed.includes(origin);
}

/** Never let a secret reach a response or a log line. */
export function scrub(text, secret) {
  let out = String(text || '');
  if (secret) out = out.split(secret).join('[redacted]');
  return out.slice(0, 300);
}

/** fetch() that gives up after `ms` milliseconds. */
export function fetchT(url, opts = {}, ms = 10000) {
  return fetch(url, { ...opts, signal: AbortSignal.timeout(ms) });
}

/** Tiny least-recently-used cache. */
export function lru(max = 300) {
  const m = new Map();
  return {
    get(k) {
      if (!m.has(k)) return undefined;
      const v = m.get(k);
      m.delete(k);
      m.set(k, v);
      return v;
    },
    set(k, v) {
      m.delete(k);
      m.set(k, v);
      while (m.size > max) m.delete(m.keys().next().value);
    },
    clear() { m.clear(); },
    get size() { return m.size; },
  };
}

/** Run async tasks with at most `limit` in flight. Never rejects: each slot is { ok, value | error }. */
export async function pool(items, limit, worker) {
  const out = new Array(items.length);
  let next = 0;
  async function lane() {
    while (next < items.length) {
      const i = next++;
      try { out[i] = { ok: true, value: await worker(items[i], i) }; } catch (error) { out[i] = { ok: false, error }; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return out;
}

export function queryOf(req) {
  try { return new URL(req.url || '/', 'http://localhost').searchParams; } catch { return new URLSearchParams(); }
}
