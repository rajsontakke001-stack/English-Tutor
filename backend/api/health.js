// GET /api/health -> which free services this server can use right now (does not call them).
import { send } from './_util.js';
import { llmStatus } from './_llm.js';
import { translatorStatus } from './_translate.js';
import { grammarStatus } from './_grammar.js';

export default async function handler(req, res) {
  send(res, 200, {
    ok: true,
    keyRequired: false,
    llm: llmStatus(),
    translate: translatorStatus(),
    grammar: grammarStatus(),
    tts: { provider: 'google-translate-tts' },
  });
}
