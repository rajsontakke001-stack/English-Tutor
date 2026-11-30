// npm run doctor  — checks every FREE service from THIS computer and tells you what works.
import { loadDotEnv } from '../backend/server/env.js';
loadDotEnv(process.cwd());
const { probeTranslate } = await import('../backend/api/_translate.js');
const { probeLLM } = await import('../backend/api/_llm.js');
const { checkGrammar } = await import('../backend/api/_grammar.js');

const ok = (b) => (b ? '✅' : '❌');
const rows = [];
const add = (name, pass, detail, hint = '') => rows.push({ name, pass, detail, hint });

for (const r of await probeTranslate()) {
  add(`Translate · ${r.id}`, r.ok, r.ok ? `${r.ms}ms  "Good morning" → ${r.sample}` : r.error, 'Needs internet. Google is the main one; MyMemory is the backup.');
}
{
  const t0 = Date.now();
  try {
    const g = await checkGrammar('he dont like tea and she have two brother');
    add('Grammar · LanguageTool', Boolean(g && g.source === 'languagetool'), g ? `${Date.now() - t0}ms  ${g.source}: ${g.corrected}` : 'no result',
      'If it says "local", the public server was busy — the built-in rules still work.');
  } catch (e) { add('Grammar · LanguageTool', false, e.message); }
}
for (const r of await probeLLM()) {
  add(`AI chat · ${r.id}`, r.ok, r.ok ? `${r.ms}ms  ${r.model}: ${r.sample}` : r.error,
    r.id === 'ollama' ? 'Is Ollama running? (ollama serve) and did you pull the model?' : 'Free keyless AI is best-effort; one working provider is enough.');
}
{
  const t0 = Date.now();
  try {
    const res = await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/beautiful', { signal: AbortSignal.timeout(8000) });
    add('Dictionary · dictionaryapi.dev', res.ok, `${Date.now() - t0}ms  HTTP ${res.status}`);
  } catch (e) { add('Dictionary · dictionaryapi.dev', false, e.message); }
}
for (const [label, tld, lang] of [['English (US)', 'com', 'en'], ['English (UK)', 'co.uk', 'en'], ['English (Indian)', 'co.in', 'en'], ['Marathi', 'com', 'mr'], ['Hindi', 'com', 'hi']]) {
  const t0 = Date.now();
  try {
    const res = await fetch(`https://translate.google.${tld}/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=hello&total=1&idx=0&textlen=5`,
      { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://translate.google.com/' }, signal: AbortSignal.timeout(8000) });
    const type = res.headers.get('content-type') || '';
    add(`Voice · ${label}`, res.ok && /audio/.test(type), `${Date.now() - t0}ms  HTTP ${res.status} ${type}`, 'If blocked, the browser voices on your device are used instead.');
  } catch (e) { add(`Voice · ${label}`, false, e.message); }
}

console.log('\nChalk & Voice — free services check\n');
for (const r of rows) console.log(`${ok(r.pass)}  ${r.name.padEnd(32)} ${String(r.detail).slice(0, 110)}`);
const bad = rows.filter((r) => !r.pass);
console.log(`\n${rows.length - bad.length}/${rows.length} working.`);
if (bad.length) { console.log('\nHints:'); for (const r of bad) if (r.hint) console.log(` • ${r.name}: ${r.hint}`); }
const chat = rows.some((r) => r.name.startsWith('AI chat') && r.pass);
if (!chat) console.log('\nNo free AI model answered. The tutor still works (scripted replies + real grammar correction).\nFor fast, unlimited answers install Ollama (https://ollama.com) and set OLLAMA_URL — see .env.example.');
