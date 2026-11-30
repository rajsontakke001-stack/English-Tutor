import { useState, useEffect, useRef, useMemo } from 'react';
import Icon from './Icon';
import { LANGUAGES, POPULAR_CODES, MAX_TRANSLATE_CHARS, getLanguage } from '../../../shared/languages';
import { translateText, TranslateError } from '../lib/translateApi';
import { copyText } from '../lib/clipboard';
import { useLearnVoice, playSegments, stopPlayback, primeSpeech } from '../lib/voiceLearn';

const SEL_KEY = 'cv_translate_langs_v1';
const DEFAULT_SEL = ['hi', 'mr'];
const TRY_THESE = ['Good morning', 'Thank you', 'How are you?', 'I love you', 'Where is the bus stop?'];
const ORDERED = [
  ...POPULAR_CODES.map(getLanguage),
  getLanguage('en'),
  ...LANGUAGES.filter((l) => !POPULAR_CODES.includes(l.code) && l.code !== 'en'),
];

function loadSel() {
  try {
    const raw = JSON.parse(localStorage.getItem(SEL_KEY) || 'null');
    const ok = Array.isArray(raw) ? raw.filter((c) => LANGUAGES.some((l) => l.code === c)) : [];
    return ok.length ? ok : DEFAULT_SEL;
  } catch {
    return DEFAULT_SEL;
  }
}

const labelOf = (l) => (l.name === l.native ? l.name : `${l.name} · ${l.native}`);

export default function Translator() {
  const [text, setText] = useState('');
  const [sel, setSel] = useState(loadSel);
  const [showAll, setShowAll] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null); // { query, from, results }
  const [copied, setCopied] = useState(null);

  const voice = useLearnVoice();
  const abortRef = useRef(null);
  const inputRef = useRef(null);
  const copyTimer = useRef(null);

  useEffect(() => () => {
    if (abortRef.current) abortRef.current.abort();
    clearTimeout(copyTimer.current);
    stopPlayback(); // leaving the screen silences the voice
  }, []);

  const shown = useMemo(
    () => (showAll ? ORDERED : ORDERED.filter((l) => POPULAR_CODES.includes(l.code) || sel.includes(l.code))),
    [showAll, sel],
  );

  function saveSel(next) {
    setSel(next);
    try { localStorage.setItem(SEL_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  }
  const toggle = (code) => saveSel(sel.includes(code) ? sel.filter((c) => c !== code) : [...sel, code]);

  async function run(override) {
    const q = (typeof override === 'string' ? override : text).trim();
    if (!q) {
      setError(new TranslateError('empty'));
      if (inputRef.current) inputRef.current.focus();
      return;
    }
    if (!sel.length) { setError(new TranslateError('pick')); return; }
    if (abortRef.current) abortRef.current.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    stopPlayback();
    setLoading(true);
    setError(null);
    try {
      const res = await translateText({ text: q, to: sel, signal: ac.signal });
      if (ac.signal.aborted) return;
      setData({ query: q, from: res.from, results: res.results });
    } catch (e) {
      if (ac.signal.aborted) return;
      setError(e instanceof TranslateError ? e : new TranslateError('network'));
    } finally {
      if (!ac.signal.aborted) setLoading(false);
    }
  }

  function onSubmit(e) {
    e.preventDefault();
    run();
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      run();
    }
  }

  function onTry(phrase) {
    setText(phrase);
    run(phrase);
  }

  function onClear() {
    if (abortRef.current) abortRef.current.abort();
    stopPlayback();
    setText('');
    setData(null);
    setError(null);
    setLoading(false);
    if (inputRef.current) inputRef.current.focus();
  }

  function onSpeak(key, spokenText, lang) {
    if (voice.phase !== 'idle' && voice.key === key) { stopPlayback(); return; }
    primeSpeech();
    playSegments([{ key, text: spokenText, lang, rate: 0.95 }]);
  }

  async function onCopy(key, value) {
    const ok = await copyText(value);
    setCopied(ok ? key : 'failed');
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(null), 1800);
  }

  function allText() {
    if (!data) return '';
    const lines = [data.query];
    data.results.forEach((r) => {
      if (r.error) return;
      lines.push(`${r.name}: ${r.text}${r.translit ? ` (${r.translit})` : ''}`);
    });
    return lines.join('\n');
  }

  const detCode = data && data.from ? data.from.split('-')[0] : '';
  const detected = detCode && detCode !== 'en' ? (LANGUAGES.find((l) => l.code === detCode) || { code: detCode, name: detCode.toUpperCase(), unknown: true }) : null;
  const sourceLang = detected && !detected.unknown ? detected.code : 'en'; // only speak languages we have a voice setup for
  const speakingKey = voice.phase !== 'idle' ? voice.key : null;

  return (
    <section className="mode translate">
      <header className="learn-head">
        <span className="ftile" data-accent="cyan"><Icon name="globe" size={26} /></span>
        <div>
          <h2>Word translator</h2>
          <p>Type a word or sentence, pick one or many languages, and see it in each — with pronunciation and a Speak button. Free, no key.</p>
        </div>
      </header>

      <form className="learn-form" onSubmit={onSubmit}>
        <label className="learn-label" htmlFor="tr-input">Word or sentence</label>
        <div className="tr-input-wrap">
          <textarea
            id="tr-input"
            ref={inputRef}
            rows={2}
            value={text}
            maxLength={MAX_TRANSLATE_CHARS}
            placeholder="e.g. Good morning"
            autoComplete="off"
            spellCheck="false"
            onChange={(e) => { setText(e.target.value); if (error && (error.code === 'empty' || error.code === 'pick')) setError(null); }}
            onKeyDown={onKeyDown}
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

        <div>
          <span className="learn-label" id="tr-langs-label">Translate into ({sel.length} selected)</span>
          <div className="tr-langs" role="group" aria-labelledby="tr-langs-label">
            {shown.map((l) => (
              <button
                key={l.code}
                type="button"
                className={'tr-chip' + (sel.includes(l.code) ? ' on' : '')}
                aria-pressed={sel.includes(l.code)}
                onClick={() => toggle(l.code)}
              >
                {sel.includes(l.code) && <Icon name="check" size={13} strokeWidth={3.2} />} {labelOf(l)}
              </button>
            ))}
          </div>
          <div className="tr-tools">
            <button type="button" className="try-chip" onClick={() => saveSel(POPULAR_CODES.slice())}>Popular</button>
            <button type="button" className="try-chip" onClick={() => saveSel(LANGUAGES.map((l) => l.code))}>All languages</button>
            <button type="button" className="try-chip" onClick={() => saveSel([])}>Clear</button>
            <button type="button" className="try-chip" onClick={() => setShowAll((v) => !v)}>
              {showAll ? 'Show fewer' : `More languages (${ORDERED.length})`}
            </button>
          </div>
        </div>

        <div className="learn-actions one">
          <button type="submit" className="btn solid lg" disabled={loading}>
            <Icon name="globe" size={20} /> {loading ? 'Translating…' : 'Translate'}
          </button>
        </div>
      </form>

      {error && (
        <div className="banner" role="alert">
          <Icon name="alert" size={18} /> {error.message}
        </div>
      )}
      {voice.error && <div className="banner" role="alert"><Icon name="alert" size={18} /> {voice.error.message}</div>}
      {voice.notice && <div className="banner" role="status"><Icon name="alert" size={18} /> {voice.notice}</div>}

      {data && (
        <div className="tr-results" aria-live="polite">
          <div className="tr-source">
            <div>
              <span className="tr-source-label">{detected ? `${detected.name} (detected)` : 'English'}</span>
              <p className="tr-source-text">{data.query}</p>
            </div>
            <div className="tr-source-actions">
              <button
                type="button"
                className={'circle-btn' + (speakingKey === 'src' ? ' on' : '')}
                onClick={() => onSpeak('src', data.query, sourceLang)}
                aria-label="Hear the original"
                title="Hear the original"
              >
                <Icon name={speakingKey === 'src' ? 'stop' : 'volume'} size={18} />
              </button>
              <button type="button" className="try-chip" onClick={() => onCopy('all', allText())}>
                {copied === 'all' ? 'Copied ✓' : copied === 'failed' ? 'Copy failed' : 'Copy all'}
              </button>
            </div>
          </div>

          <div className="tr-grid">
            {data.results.map((r) => {
              const lang = getLanguage(r.code);
              const key = 'tr-' + r.code;
              return (
                <article key={r.code} className="tr-card">
                  <header className="tr-card-head">
                    <span className="tr-card-lang">{r.name}</span>
                    {r.native !== r.name && <span className="tr-card-native">{r.native}</span>}
                  </header>
                  {r.error ? (
                    <p className="tr-fail">Couldn't translate to {r.name} right now. Try again.</p>
                  ) : (
                    <>
                      <p className="tr-text" lang={r.code} dir={lang.rtl ? 'rtl' : undefined}>{r.text}</p>
                      {r.translit && <p className="tr-translit">{r.translit}</p>}
                      <div className="tr-actions">
                        <button
                          type="button"
                          className={'try-chip tr-speak' + (speakingKey === key ? ' on' : '')}
                          onClick={() => onSpeak(key, r.text, r.code)}
                        >
                          <Icon name={speakingKey === key ? 'stop' : 'volume'} size={14} /> {speakingKey === key ? 'Stop' : 'Speak'}
                        </button>
                        <button type="button" className="try-chip" onClick={() => onCopy(key, r.text)}>
                          <Icon name="copy" size={14} /> {copied === key ? 'Copied ✓' : 'Copy'}
                        </button>
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
