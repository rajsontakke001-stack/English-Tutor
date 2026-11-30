# Chalk & Voice — 100% FREE setup (koi key nahi, koi paid service nahi)

Is version me **Claude / Gemini / Google Cloud ki koi key nahi chahiye**. Sab kuch free hai.

## 1. Chalane ka tareeka (2 minute)

```bash
npm install
npm run dev          # http://localhost:5173
```

Production jaisa chalana ho to:

```bash
npm run build
npm start            # http://localhost:3000   (frontend + backend ek hi server)
```

Mic ke liye Chrome/Edge use karein. Phone par mic chahiye to `npm run dev:https`.

## 2. Check karein ki free services aapke internet par chal rahi hain

```bash
npm run doctor
```

Ye har free service ko live test karta hai (translate, grammar, AI chat, dictionary, voice) aur
✅/❌ dikhata hai. Kam se kam **ek** AI provider ✅ ho to tutor real AI se jawab dega.

## 3. Kaun sa feature kis free cheez se chalta hai

| Feature | Free engine | Limit |
|---|---|---|
| **AI Tutor ka jawab** | Ollama (aapke PC par) → Pollinations → OVHcloud, jo pehle chale | Keyless services "best effort" hain; busy ho to agla try hota hai |
| **Grammar correction** | LanguageTool (asli grammar engine) + built-in rules | ~20 requests/min; fail ho to built-in rules |
| **Word Translator** | Google Translate (web endpoint) → MyMemory | Google unofficial hai; MyMemory ~5,000 chars/din |
| **Meaning / pronunciation / examples** | dictionaryapi.dev + translator (+ AI agar zaroorat ho) | — |
| **Voice / Accent** | Browser ki voices **ya** free server voice (`/api/tts`) | Ek request me 200 characters (app khud tod deta hai) |
| **Mic (bolna)** | Browser ka Speech Recognition | Chrome/Edge best |

AI ke saare providers fail ho jayen to tutor **band nahi hota**: scripted jawab milte hain aur
grammar correction phir bhi kaam karti hai.

## 4. Fast & unlimited AI chahiye? (recommended)

Free keyless AI kabhi slow ya busy ho sakta hai. Sabse achha free option apne PC par model chalana hai:

1. https://ollama.com se **Ollama** install karein.
2. `ollama pull llama3.2:3b`  (chhota, fast; 4–8 GB RAM kaafi)
3. `.env.example` ko copy karke `.env.local` banayein aur ye line khol dein:
   ```
   OLLAMA_URL=http://127.0.0.1:11434
   OLLAMA_MODEL=llama3.2:3b
   ```
4. `npm run dev` dobara chalayein. `npm run doctor` me "AI chat · ollama" ✅ aana chahiye.

Ab jawab real time me aate hain, unlimited, aur koi data bahar nahi jata.

## 5. Accent kaise kaam karta hai

Voice settings me **Voice engine** hai:

- **Auto** (default): device par us accent ki voice ho to wahi; warna free server voice (asli accent ke saath).
- **Natural**: hamesha server voice — har phone/laptop par same accent (US, UK, Australian, Indian, Canadian, Irish, South African) aur Hindi, Marathi, Gujarati, Bengali, Tamil, Telugu, Kannada, Malayalam, Punjabi.
- **This device**: sirf device ki voices (offline chalta hai).

## 6. ⚠️ Zaroori: purani keys revoke karein

Aapke purane project ki `.env.example` aur `.env.local` me **asli API keys likhi thi** (Anthropic aur Google).
Zip share hone ke baad wo leak maani jaati hain. Is naye version me koi key nahi hai, par purani keys ko
**console me jaakar delete/revoke** kar dein:

- Anthropic: https://console.anthropic.com → Settings → API keys
- Google: https://console.cloud.google.com → APIs & Services → Credentials

## 7. Deploy

- **Apne PC / VPS / Render / Railway**: `npm run build && npm start` (Node 18+). Sabse simple aur reliable.
- **Vercel**: `backend/api/` folder serverless functions ban jata hai. Free plan me function time limit chhoti hai,
  isliye slow AI jawab kat sakte hain — Node server behtar hai.

Public deploy par `.env.local` me `AI_ALLOWED_ORIGINS=https://aapki-site.com` aur rate limits set karein.

## Problems?

| Problem | Fix |
|---|---|
| "Backend not reachable" | `npm run dev` ya `npm start` se chalayein (sirf static hosting par `/api` nahi hota) |
| Tutor scripted jawab de raha hai | `npm run doctor` chalayein; ya Ollama lagayein (upar #4) |
| Translate me "could not be reached" | Internet check karein; `npm run doctor` me Translate ✅ dekhein |
| Voice nahi aa rahi | Voice settings → Test Voice; Engine **This device** ya **Natural** try karein |
| Mic kaam nahi kar raha | Chrome/Edge, `localhost` ya https, mic permission allow |
