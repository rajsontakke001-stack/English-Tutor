import { useState, useEffect, useRef } from 'react';
import Icon from './Icon';
import { LANGUAGES, DEFAULT_LANGUAGE, MAX_INPUT_CHARS, getLanguage } from '../../../shared/languages';
import { fetchMeaning, checkMeaningService, MeaningError } from '../lib/meaningApi';
import {
  useLearnVoice,
  playSegments,
  pausePlayback,
  resumePlayback,
  stopPlayback,
  primeSpeech,
  buildSegments,
  exampleSegments,
} from '../lib/voiceLearn';

const LANG_KEY = 'cv_learn_lang_v1';
const TRY_THESE = ['beautiful', 'grateful', 'break the ice', 'She sells sea shells'];

function loadLang() {
  try {
    const c = localStorage.getItem(LANG_KEY);
    return LANGUAGES.some((l) => l.code === c) ? c : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through to the old way */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function meaningText(d, lang) {
  const lines = [`${d.headword}${d.partOfSpeech ? ` (${d.partOfSpeech})` : ''}`];
  const pr = [d.pronunciation.ipa, d.pronunciation.respelling, d.pronunciation.native].filter(Boolean).join('  ·  ');
  if (pr) lines.push(`Pronunciation: ${pr}`);
  lines.push('', `${lang.name}: ${d.meaning}`, '', d.explanation);
  return lines.join('\n');
}

function fullText(d, lang) {
  const lines = [meaningText(d, lang)];
  if (lang.code !== 'en' && d.englishMeaning) lines.push('', `English: ${d.englishMeaning}`);
  if (d.examples.length) {
    lines.push('', 'Examples:');
    d.examples.forEach((e, i) => {
      lines.push(`${i + 1}. ${e.english}`);
      if (e.translation) lines.push(`   ${e.translation}`);
    });
  }
  if (d.synonyms.length) lines.push('', `Similar words: ${d.synonyms.join(', ')}`);
  if (d.note) lines.push('', d.note);
  return lines.join('\n');
}

export default function WordLearning() {
  const [text, setText] = useState('');
  const [langCode, setLangCode] = useState(loadLang);
  const [slow, setSlow] = useState(false);
  const [withExamples, setWithExamples] = useState(true);
  const [lesson, setLesson] = useState(null); // { data, code, query }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [service, setService] = useState('checking'); // checking | configured | not-configured | unreachable
  const [copied, setCopied] = useState(null); // 'meaning' | 'all' | 'failed' | null

  const voice = useLearnVoice();
  const abortRef = useRef(null);
  const inputRef = useRef(null);
  const copyTimer = useRef(null);

  const lang = getLanguage(langCode);
  const trimmed = text.trim();
  const busy = voice.phase !== 'idle';
  const active = busy ? voice.key : null; // which block is being read aloud right now

  useEffect(() => {
    let alive = true;
    checkMeaningService().then((s) => { if (alive) setService(s); });
    return () => {
      alive = false;
      if (abortRef.current) abortRef.current.abort();
      clearTimeout(copyTimer.current);
      stopPlayback(); // leaving the screen silences the voice
    };
  }, []);

  /** Ask the AI. Returns the lesson, or null if it failed / was cancelled. */
  async function loadLesson(opts = {}) {
    const q = (opts.text !== undefined ? opts.text : text).trim();
    const code = opts.code || langCode;
    if (!q) {
      setError(new MeaningError('empty'));
      if (inputRef.current) inputRef.current.focus();
      return null;
    }
    if (abortRef.current) abortRef.current.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    stopPlayback();
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMeaning({ text: q, language: code, signal: ac.signal });
      if (ac.signal.aborted) return null;
      const next = { data, code, query: q };
      setLesson(next);
      setLoading(false);
      setService('configured');
      return next;
    } catch (e) {
      if (ac.signal.aborted) return null; // replaced by a newer request
      const err = e instanceof MeaningError ? e : new MeaningError('network');
            setError(err);
      setLoading(false);
      return null;
    }
  }

  function startSpeaking(l) {
    playSegments(buildSegments(l.data, l.code, { examples: withExamples, slow }));
  }

  function onMeaning(e) {
    if (e) e.preventDefault();
    loadLesson();
  }

  async function onSpeak() {
    primeSpeech();
    let l = lesson;
    if (!l || l.query !== trimmed || l.code !== langCode) {
      l = await loadLesson();
      if (!l) return;
    }
    startSpeaking(l);
  }

  function onPlay() {
    if (!lesson) return;
    primeSpeech();
    startSpeaking(lesson);
  }

  function onSpeakWord() {
    if (!lesson) return;
    primeSpeech();
    playSegments([{ key: 'word', text: lesson.data.headword, lang: 'en', rate: slow ? 0.7 : 0.85 }]);
  }

  function onSpeakExample(i) {
    if (!lesson) return;
    primeSpeech();
    playSegments(exampleSegments(lesson.data, lesson.code, { slow }, i));
  }

  function onChangeLanguage(code) {
    setLangCode(code);
    try { localStorage.setItem(LANG_KEY, code); } catch { /* ignore */ }
    stopPlayback();
    // Show the same word in the new language right away.
    if (lesson || loading) loadLesson({ code, text: lesson ? lesson.query : text });
  }

  function onTry(word) {
    setText(word);
    loadLesson({ text: word });
  }

  function onClear() {
    if (abortRef.current) abortRef.current.abort();
    stopPlayback();
    setText('');
    setLesson(null);
    setError(null);
    setLoading(false);
    if (inputRef.current) inputRef.current.focus();
  }

  async function onCopy(kind) {
    if (!lesson) return;
    const lg = getLanguage(lesson.code);
    const ok = await copyText(kind === 'all' ? fullText(lesson.data, lg) : meaningText(lesson.data, lg));
    setCopied(ok ? kind : 'failed');
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(null), 1800);
  }

  const d = lesson ? lesson.data : null;
  const lessonLang = lesson ? getLanguage(lesson.code) : lang;
  const dir = lessonLang.rtl ? 'rtl' : undefined;

  const labelFor = (key) => {
    if (key === 'word') return 'pronunciation';
    if (key === 'meaning') return `meaning in ${lessonLang.name}`;
    if (key === 'explanation') return `explanation in ${lessonLang.name}`;
    if (key && key.startsWith('ex')) return `example ${Number(key.slice(2)) + 1}`;
    return '';
  };

  let statusText = 'Type a word, then press Meaning or Speak.';
  if (voice.phase === 'playing') statusText = `Speaking the ${labelFor(voice.key)}…`;
  else if (voice.phase === 'paused') statusText = 'Paused — press Resume to continue.';
  else if (lesson) statusText = 'Ready. Press Speak or Play to listen.';

  const setupBanner = service === 'unreachable';

  return (
    <section className="mode learn">
      <header className="learn-head">
        <span className="ftile" data-accent="orchid"><Icon name="globe" size={26} /></span>
        <div>
          <h2>Word meaning, explained aloud</h2>
          <p>Type any English word or sentence. Get the meaning, pronunciation and examples in the language you choose — free, no key.</p>
        </div>
      </header>

      {setupBanner && (
        <div className="banner" role="status">
          <Icon name="alert" size={18} />
          <strong>Backend not reachable.</strong> Run the app with <code>npm run dev</code> (or <code>npm start</code>) so{' '}
          <code>/api/meaning</code> exists, and make sure you are online.
        </div>
      )}

      <form className="learn-form" onSubmit={onMeaning}>
        <label className="learn-label" htmlFor="learn-input">Word or sentence</label>
        <div className="learn-input">
          <Icon name="search" size={20} />
          <input
            id="learn-input"
            ref={inputRef}
            type="text"
            value={text}
            maxLength={MAX_INPUT_CHARS}
            placeholder="e.g. beautiful"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck="false"
            onChange={(e) => { setText(e.target.value); if (error && error.code === 'empty') setError(null); }}
          />
          {text && (
            <button type="button" className="search-clear" onClick={onClear} aria-label="Clear">
              <Icon name="x" size={14} strokeWidth={2.6} />
            </button>
          )}
        </div>

        <div className="try-row" aria-label="Quick examples">
          {TRY_THESE.map((w) => (
            <button key={w} type="button" className="try-chip" onClick={() => onTry(w)} disabled={loading}>{w}</button>
          ))}
        </div>

        <div className="learn-opts">
          <div className="lang-field">
            <label className="learn-label" htmlFor="learn-lang">Explain in</label>
            <div className="lang-select">
              <Icon name="globe" size={18} />
              <span className="lang-value">{lang.name === lang.native ? lang.name : `${lang.name} — ${lang.native}`}</span>
              <select id="learn-lang" value={langCode} onChange={(e) => onChangeLanguage(e.target.value)}>
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>{l.name === l.native ? l.name : `${l.name} — ${l.native}`}</option>
                ))}
              </select>
              <Icon name="chevron-down" size={16} />
            </div>
          </div>
          <div className="speed-field">
            <span className="learn-label" id="speed-label">Voice speed</span>
            <div className="seg" role="radiogroup" aria-labelledby="speed-label">
              <button type="button" role="radio" aria-checked={!slow} className={!slow ? 'on' : ''} onClick={() => setSlow(false)}>Normal</button>
              <button type="button" role="radio" aria-checked={slow} className={slow ? 'on' : ''} onClick={() => setSlow(true)}>Slow</button>
            </div>
          </div>
        </div>

        <label className="check-line">
          <input type="checkbox" checked={withExamples} onChange={(e) => setWithExamples(e.target.checked)} />
          <span>Also read the example sentences aloud</span>
        </label>

        <div className="learn-actions">
          <button type="submit" className="btn solid lg" disabled={loading}>
            <Icon name="sparkle" size={20} /> {loading ? 'Looking it up…' : 'Meaning'}
          </button>
          <button
            type="button"
            className={'btn speak-btn lg' + (busy ? ' live' : '')}
            onClick={onSpeak}
            disabled={loading}
          >
            <Icon name="volume" size={20} /> Speak
          </button>
        </div>
      </form>

      {/* Voice controls */}
      <div className={'vdock ' + voice.phase} role="group" aria-label="Voice controls">
        <div className="vdock-top">
          <span className="vwave" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></span>
          <span className="vstatus" aria-live="polite">{statusText}</span>
          {busy && voice.total > 1 && <span className="vcount">{voice.index + 1}/{voice.total}</span>}
        </div>
        <div className="vbtns">
          <button type="button" className="vbtn" onClick={onPlay} disabled={!lesson || busy}>
            <Icon name="play" size={18} /> Play
          </button>
          <button type="button" className="vbtn" onClick={pausePlayback} disabled={voice.phase !== 'playing'}>
            <Icon name="pause" size={18} /> Pause
          </button>
          <button type="button" className="vbtn" onClick={resumePlayback} disabled={voice.phase !== 'paused'}>
            <Icon name="resume" size={18} /> Resume
          </button>
          <button type="button" className="vbtn stop" onClick={stopPlayback} disabled={!busy}>
            <Icon name="stop" size={18} /> Stop
          </button>
        </div>
        {voice.notice && <p className="vnote warn"><Icon name="alert" size={15} /> {voice.notice}</p>}
        {voice.error && (
          <p className="vnote err" role="alert">
            <Icon name="alert" size={15} /> {voice.error.message}
            {lesson && <button type="button" className="link-btn" onClick={onPlay}>Try again</button>}
          </p>
        )}
      </div>

      {/* Loading / error / result */}
      {loading && (
        <div className="lesson skeleton" aria-busy="true" aria-live="polite">
          <span className="sr-only">Asking the AI…</span>
          <div className="sk w40" /><div className="sk w90" /><div className="sk w75" /><div className="sk w90" /><div className="sk w60" />
        </div>
      )}

      {error && !loading && (
        <div className={'lesson-error' + (error.code === 'empty' ? ' soft' : '')} role="alert">
          <Icon name="alert" size={20} />
          <div>
            <p>{error.message}</p>
            {error.code !== 'empty' && error.code !== 'not-configured' && trimmed && (
              <button type="button" className="btn ghost mini" onClick={() => loadLesson()}>
                <Icon name="replay" size={15} /> Try again
              </button>
            )}
          </div>
        </div>
      )}

      {d && !loading && (
        <article className="lesson" key={lesson.query + lesson.code}>
          <header className="lesson-top">
            <div>
              <h3 className="lesson-word">{d.headword}</h3>
              <div className="lesson-meta">
                {d.partOfSpeech && <span className="pos">{d.partOfSpeech}</span>}
                <span className="pos soft">{lessonLang.name}</span>
              </div>
            </div>
            <button type="button" className="circle-btn" onClick={onSpeakWord} aria-label="Hear the pronunciation" title="Hear the pronunciation">
              <Icon name="volume" size={20} />
            </button>
          </header>

          <div className={'lblock' + (active === 'word' ? ' speaking' : '')}>
            <h4><Icon name="headphones" size={16} /> Pronunciation</h4>
            <div className="pron-row">
              {d.pronunciation.ipa && <span className="pron ipa" title="IPA">{d.pronunciation.ipa}</span>}
              {d.pronunciation.respelling && <span className="pron resp" title="Say it like this">{d.pronunciation.respelling}</span>}
              {d.pronunciation.native && <span className="pron native" lang={lesson.code} dir={dir}>{d.pronunciation.native}</span>}
            </div>
          </div>

          <div className={'lblock' + (active === 'meaning' ? ' speaking' : '')}>
            <h4><Icon name="globe" size={16} /> Meaning in {lessonLang.name}</h4>
            <p className="l-big" lang={lesson.code} dir={dir}>{d.meaning}</p>
            {lesson.code !== 'en' && d.englishMeaning && <p className="l-small">English: {d.englishMeaning}</p>}
          </div>

          <div className={'lblock' + (active === 'explanation' ? ' speaking' : '')}>
            <h4><Icon name="sparkle" size={16} /> Simple explanation</h4>
            <p lang={lesson.code} dir={dir}>{d.explanation}</p>
          </div>

          {d.examples.length > 0 && (
            <div className="lblock">
              <h4><Icon name="chat" size={16} /> Example sentences</h4>
              <ol className="examples">
                {d.examples.map((ex, i) => (
                  <li key={i} className={active === 'ex' + i ? 'speaking' : ''}>
                    <div className="ex-en">
                      <span>{ex.english}</span>
                      <button type="button" className="icon-btn" onClick={() => onSpeakExample(i)} aria-label={`Hear example ${i + 1}`} title="Hear this example">
                        <Icon name="volume" size={17} />
                      </button>
                    </div>
                    {ex.translation && <div className="ex-tr" lang={lesson.code} dir={dir}>{ex.translation}</div>}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {d.synonyms.length > 0 && (
            <div className="syn-row">
              <span>Similar words</span>
              {d.synonyms.map((s) => <span key={s} className="tag">{s}</span>)}
            </div>
          )}

          {d.note && <p className="lesson-note" lang={lesson.code} dir={dir}><Icon name="alert" size={15} /> {d.note}</p>}

          <div className="copy-row">
            <button type="button" className="btn ghost mini" onClick={() => onCopy('meaning')}>
              <Icon name={copied === 'meaning' ? 'check' : 'copy'} size={16} /> {copied === 'meaning' ? 'Copied!' : 'Copy meaning'}
            </button>
            <button type="button" className="btn ghost mini" onClick={() => onCopy('all')}>
              <Icon name={copied === 'all' ? 'check' : 'copy'} size={16} /> {copied === 'all' ? 'Copied!' : 'Copy everything'}
            </button>
            {copied === 'failed' && <span className="copy-fail" role="status">Couldn't copy. Select the text and copy it manually.</span>}
          </div>
        </article>
      )}
    </section>
  );
}
