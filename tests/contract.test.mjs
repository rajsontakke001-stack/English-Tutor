// Contract test: the browser clients in src/lib talk to the real backend (fake internet upstream).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../backend/server/index.js';
import { callTutor, checkTutorService, TutorError } from '../frontend/src/lib/aiEngine.js';
import { translateText, TranslateError } from '../frontend/src/lib/translateApi.js';
import { fetchMeaning, checkMeaningService } from '../frontend/src/lib/meaningApi.js';

const realFetch = globalThis.fetch;
let server; let base; let backendDown = false;
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });

function upstream(url, init) {
  const u = new URL(url);
  if (u.hostname === 'translate.googleapis.com') {
    const tl = u.searchParams.get('tl');
    const t = { hi: 'सुप्रभात', mr: 'शुभ प्रभात' }[tl] || 'x';
    return json([[[t, 'Good morning', null, null, 10], [null, null, 'suprabhat', 'Good morning']], null, 'en']);
  }
  if (u.hostname === 'api.languagetool.org') {
    const text = new URLSearchParams(String(init.body)).get('text');
    return /don't/.test(text)
      ? json({ matches: [{ message: 'Agreement', offset: 3, length: 5, replacements: [{ value: "doesn't" }], rule: { id: 'X', category: { id: 'GRAMMAR' } } }] })
      : json({ matches: [] });
  }
  if (u.hostname === 'text.pollinations.ai') return json({ choices: [{ message: { content: 'Nice! Why do you like it?' } }] });
  if (u.hostname === 'api.dictionaryapi.dev') {
    return json([{ phonetic: '/ˈbjuːtɪfəl/', meanings: [{ partOfSpeech: 'adjective', definitions: [{ definition: 'Pleasing to the senses.', example: 'A beautiful day.' }, { definition: 'Lovely.', example: 'She is beautiful.' }] }] }]);
  }
  throw new Error('unexpected ' + url);
}

before(async () => {
  server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  globalThis.fetch = (url, init = {}) => {
    const s = String(url);
    if (s.startsWith('/')) return backendDown ? Promise.reject(new TypeError('fetch failed')) : realFetch(base + s, init);
    if (s.startsWith(base)) return realFetch(s, init);
    try { return Promise.resolve(upstream(s, init)); } catch (e) { return Promise.reject(e); }
  };
});
after(() => { globalThis.fetch = realFetch; server.close(); });

test('tutor client <-> /api/chat', async () => {
  assert.equal(await checkTutorService(), 'ready');
  const r = await callTutor({ text: "he don't like tea", history: [{ role: 'assistant', content: 'Hi!' }], scenario: 'free' });
  assert.equal(r.reply, 'Nice! Why do you like it?');
  assert.equal(r.hasError, true);
  assert.equal(r.corrected, "he doesn't like tea");
  assert.equal(r.source, 'pollinations');
});

test('tutor client reports a missing backend as "network" (the UI then uses Practice Mode)', async () => {
  backendDown = true;
  await assert.rejects(() => callTutor({ text: 'hello' }), (e) => e instanceof TutorError && e.code === 'network');
  assert.equal(await checkTutorService(), 'unreachable');
  backendDown = false;
});

test('translator client <-> /api/translate', async () => {
  const r = await translateText({ text: 'Good morning', to: ['hi', 'mr'] });
  assert.equal(r.from, 'en');
  assert.equal(r.results[0].text, 'सुप्रभात');
  assert.equal(r.results[0].translit, 'suprabhat');
  await assert.rejects(() => translateText({ text: '', to: ['hi'] }), (e) => e instanceof TranslateError && e.code === 'empty');
});

test('meaning client <-> /api/meaning', async () => {
  assert.equal(await checkMeaningService(), 'configured');
  const l = await fetchMeaning({ text: 'beautiful', language: 'hi' });
  assert.equal(l.partOfSpeech, 'adjective');
  assert.ok(l.meaning && l.explanation && l.examples.length === 2);
  assert.ok(l.examples.every((e) => e.english && e.translation));
});
