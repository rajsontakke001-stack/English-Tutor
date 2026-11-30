// Free language-model access for the tutor, with automatic fallback. No key is required.
// Providers, tried in this order (first one that answers wins):
//   1. ollama       – your own PC (set OLLAMA_URL, e.g. http://127.0.0.1:11434). Unlimited & private.
//   2. custom       – any OpenAI-compatible endpoint you choose (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL),
//                     for example a free-tier key from Groq/OpenRouter. Entirely optional.
//   3. pollinations – https://text.pollinations.ai (keyless, best effort)
//   4. ovh          – OVHcloud AI Endpoints, anonymous tier (keyless, ~2 requests/min per IP)
// A provider that fails is skipped for a short cool-down so the next answers stay fast.
// If every provider fails, chat() throws and the caller uses its offline reply.
import { fetchT } from './_util.js';

const COOLDOWN_MS = 45000;
const state = {}; // id -> { until }
let ovhModel = { id: '', at: 0 };

const POLLINATIONS_JUNK = /\n*(?:---+\s*\n)?(?:\*{0,2}\s*)?(?:Powered by Pollinations|Support Pollinations|\*\*Support Pollinations|IMPORTANT NOTICE|🌸 Ad).*$/is;

export function cleanLLMText(raw) {
  let t = String(raw || '');
  t = t.replace(POLLINATIONS_JUNK, '');
  t = t.replace(/<think>[\s\S]*?<\/think>/gi, '');
  return t.trim();
}

function providers() {
  const list = [];
  if (process.env.OLLAMA_URL) {
    list.push({
      id: 'ollama',
      url: `${process.env.OLLAMA_URL.replace(/\/+$/, '')}/v1/chat/completions`,
      headers: {},
      model: () => process.env.OLLAMA_MODEL || 'llama3.2:3b',
    });
  }
  if (process.env.LLM_BASE_URL && process.env.LLM_MODEL) {
    list.push({
      id: 'custom',
      url: `${process.env.LLM_BASE_URL.replace(/\/+$/, '')}/chat/completions`,
      headers: process.env.LLM_API_KEY ? { Authorization: `Bearer ${process.env.LLM_API_KEY}` } : {},
      model: () => process.env.LLM_MODEL,
    });
  }
  list.push({
    id: 'pollinations',
    url: 'https://text.pollinations.ai/openai?referrer=chalk-voice-tutor',
    headers: {},
    model: () => process.env.POLLINATIONS_MODEL || 'openai',
    extra: { private: true },
  });
  list.push({
    id: 'ovh',
    url: `${(process.env.OVH_BASE_URL || 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1').replace(/\/+$/, '')}/chat/completions`,
    headers: {},
    model: () => pickOvhModel(),
  });
  return list;
}

async function pickOvhModel() {
  if (process.env.OVH_MODEL) return process.env.OVH_MODEL;
  if (ovhModel.id && Date.now() - ovhModel.at < 3600000) return ovhModel.id;
  const base = (process.env.OVH_BASE_URL || 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1').replace(/\/+$/, '');
  try {
    const res = await fetchT(`${base}/models`, {}, 5000);
    const data = await res.json();
    const ids = (data.data || []).map((m) => m.id).filter((id) => !/embed|whisper|tts|stt|bge|flux|sdxl|reranker|vision|vl\b/i.test(id));
    const prefs = [/gpt-oss-120b/i, /llama.*3.*70b/i, /qwen.*(32b|72b|30b)/i, /mistral.*(small|nemo|7b)/i, /llama/i, /gpt-oss/i];
    for (const p of prefs) {
      const hit = ids.find((id) => p.test(id));
      if (hit) { ovhModel = { id: hit, at: Date.now() }; return hit; }
    }
    if (ids[0]) { ovhModel = { id: ids[0], at: Date.now() }; return ids[0]; }
  } catch { /* fall through */ }
  return 'Meta-Llama-3_3-70B-Instruct';
}

export function llmStatus() {
  const now = Date.now();
  return providers().map((p) => ({ id: p.id, cooling: (state[p.id]?.until || 0) > now }));
}

async function callProvider(p, { system, messages, maxTokens, temperature, timeoutMs }) {
  const model = await p.model();
  const body = {
    model,
    messages: [...(system ? [{ role: 'system', content: system }] : []), ...messages],
    max_tokens: maxTokens,
    temperature,
    stream: false,
    ...(p.extra || {}),
  };
  const res = await fetchT(p.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...p.headers },
    body: JSON.stringify(body),
  }, timeoutMs);
  if (!res.ok) {
    const err = new Error(`${p.id} ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  const text = cleanLLMText(data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content);
  if (!text) throw new Error(`${p.id} empty`);
  return { text, provider: p.id, model };
}

/** chat({ system, messages:[{role,content}], maxTokens, temperature }) -> { text, provider, model } */
export async function chat({ system = '', messages, maxTokens = 220, temperature = 0.7, timeoutMs = 9000, budgetMs = 20000 }) {
  const started = Date.now();
  const all = providers();
  const now = Date.now();
  const ready = all.filter((p) => (state[p.id]?.until || 0) <= now);
  const queue = ready.length ? ready : all; // everything cooling down: try anyway rather than give up
  let lastErr = null;
  for (const p of queue) {
    if (Date.now() - started > budgetMs) break;
    try {
      const out = await callProvider(p, { system, messages, maxTokens, temperature, timeoutMs });
      state[p.id] = { until: 0 };
      return out;
    } catch (e) {
      lastErr = e;
      state[p.id] = { until: Date.now() + (e.status === 429 ? 60000 : COOLDOWN_MS) };
    }
  }
  const err = new Error(lastErr ? lastErr.message : 'no-llm');
  err.code = 'llm-unavailable';
  throw err;
}

/** Pull the first JSON object out of a model reply (models often wrap it in prose or fences). */
export function extractJson(text) {
  const s = String(text || '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(s.slice(start, end + 1)); } catch { return null; }
}

/** Test helper: forget cool-downs and cached model names. */
export function _resetForTests() {
  for (const k of Object.keys(state)) delete state[k];
  ovhModel = { id: '', at: 0 };
}

/** Diagnostics: try every language-model provider on its own. */
export async function probeLLM() {
  const out = [];
  for (const p of providers()) {
    const t0 = Date.now();
    try {
      const r = await callProvider(p, { system: 'Reply in one short sentence.', messages: [{ role: 'user', content: 'Say hello to an English learner.' }], maxTokens: 40, temperature: 0.3, timeoutMs: 12000 });
      out.push({ id: p.id, ok: true, ms: Date.now() - t0, sample: r.text.slice(0, 80), model: r.model });
    } catch (e) {
      out.push({ id: p.id, ok: false, ms: Date.now() - t0, error: e.message });
    }
  }
  return out;
}
