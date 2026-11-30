# Chalk & Voice — English Speaking Coach (free edition)

React + Vite frontend and a separate **plain Node.js backend** (zero extra backend dependencies).
**No API key and no paid service is needed.** Setup: see [`FREE_SETUP.md`](FREE_SETUP.md).

```bash
npm install
npm run dev        # development  → http://localhost:5173
npm run doctor     # checks every free service from your computer
npm test           # offline tests of the backend and the client/server contract
npm run build && npm start   # production → http://localhost:3000
```

## Features

| Mode | What it does |
|---|---|
| **Speak freely** | Talk (or type) to an AI tutor that answers in real time, speaks back, and corrects your grammar. 5 role-play scenarios. Ask "what does *grateful* mean in Marathi?" and it answers instantly. |
| **Word Translator** | Type "Good morning" → Hindi, Marathi, and 35+ languages at once, with romanised pronunciation, Speak and Copy. |
| **AI Word Meaning & Voice Learning** | Meaning, IPA pronunciation, simple explanation and examples in your language, read aloud. |
| Word practice · Read paragraphs · Tongue twisters · Weak words · 60s sprint · Record & compare | Pronunciation scoring with the browser microphone. |

## Project structure

```text
frontend/       React UI, components, styles, browser-side libraries
backend/api/    HTTP API handlers and backend services
backend/server/ Production Node.js HTTP server
shared/         Language definitions shared by frontend and backend
scripts/        Local diagnostics
 tests/         Backend and API-contract tests
```

The root `package.json` coordinates development and builds. Vite serves `frontend/` and proxies `/api/*` to `backend/api/`; production Node serves the built frontend and the same API handlers.

## How the backend works (`backend/api/`)

```
Browser ── /api/chat ───────▶ free AI chain (Ollama → Pollinations → OVHcloud) + LanguageTool grammar
        ── /api/translate ──▶ Google Translate web endpoint → MyMemory
        ── /api/meaning ────▶ dictionaryapi.dev + translator (+ AI when needed)
        ── /api/tts ────────▶ free voice proxy (every English accent + Indian languages)
        ── /api/health ─────▶ which free services are ready
```

- `npm run dev` mounts these through Vite; `npm start` serves `dist/` plus the same handlers (`backend/server/index.js`).
- Every service has a fallback; if all free AI models are down the tutor still answers (scripted) and still corrects grammar.
- Optional settings (own Ollama model, own LanguageTool server, rate limits): `.env.example`.

## Voices and accents

`frontend/src/lib/voices.js` decides per request between a voice installed on the device and the free server voice
(`frontend/src/lib/serverTts.js`). Modes: **Auto**, **Natural** (same real accent everywhere), **This device** (offline).

## Honest limits

- Free keyless AI/translation/voice endpoints are *best effort*: they can be slow, rate-limited or change.
  `npm run doctor` shows what works on your network; Ollama gives fast, unlimited AI on your own PC.
- Browser speech recognition (the microphone) works best in Chrome/Edge and needs internet there.
