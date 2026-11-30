import { useMemo, useState } from 'react';
import Icon from './Icon';
import RobotAvatar from './RobotAvatar';
import { MODES } from '../lib/modes';
import { getStats, getWeakWords } from '../lib/stats';
import { recognitionSupported } from '../lib/speech';
import { listScenarios } from '../lib/tutorBrain';
import { PASSAGES } from '../data/passages';
import { WORDS } from '../data/words';
import { TONGUE_TWISTERS } from '../data/tongueTwisters';
import { LANGUAGES } from '../../../shared/languages';

// Small status chips shown on each card. `ok` = green check, `no` = red cross, none = neutral.
function cardTags(key, stats, weakCount, micOk) {
  const mic = micOk
    ? { ok: true, text: 'Voice input' }
    : { no: true, text: 'Type instead' };
  switch (key) {
    case 'talk': return [mic, { text: `${listScenarios().length} scenarios` }];
    case 'translate': return [{ ok: true, text: 'Free · no key' }, { text: `${LANGUAGES.length} languages` }];
    case 'learn': return [{ ok: true, text: 'Free · no key' }, { text: `${LANGUAGES.length} languages` }];
    case 'words': return [mic, { text: `${WORDS.length} words` }];
    case 'read': return [mic, { text: stats.bestScore ? `Best ${stats.bestScore}%` : `${PASSAGES.length} sentences` }];
    case 'twisters': return [mic, { text: `${TONGUE_TWISTERS.length} twisters` }];
    case 'weak': return [
      mic,
      weakCount > 0 ? { text: `${weakCount} to review` } : { ok: true, text: 'Nothing to review' },
    ];
    case 'sprint': return [
      micOk ? { ok: true, text: 'Voice input' } : { no: true, text: 'Needs Chrome' },
      { text: stats.bestSprint ? `Best ${stats.bestSprint} words` : '60 seconds' },
    ];
    case 'record': return [{ text: 'Native voice playback' }];
    default: return [];
  }
}

function Tag({ ok, no, text }) {
  return (
    <span className="tag">
      {(ok || no) && (
        <i className={'tag-badge ' + (ok ? 'ok' : 'no')}>
          <Icon name={ok ? 'check' : 'x'} size={11} strokeWidth={3.4} />
        </i>
      )}
      {text}
    </span>
  );
}

export default function Dashboard({ visible, pinned, onOpen, onTogglePin, onCustomize, onMicCheck }) {
  const [query, setQuery] = useState('');
  const stats = getStats();
  const weakCount = getWeakWords(99).length;
  const micOk = useMemo(() => recognitionSupported(), []);

  const q = query.trim().toLowerCase();
  const shown = MODES
    .filter((m) => visible.includes(m.key))
    .filter((m) => !q || m.title.toLowerCase().includes(q) || m.blurb.toLowerCase().includes(q))
    .sort((a, b) => Number(pinned.includes(b.key)) - Number(pinned.includes(a.key)));

  const tiles = [
    { icon: 'flame', value: stats.streak, label: 'day streak' },
    { icon: 'chat', value: stats.turns, label: stats.turns === 1 ? 'tutor reply' : 'tutor replies' },
    { icon: 'trophy', value: stats.bestScore ? stats.bestScore + '%' : '–', label: 'best reading' },
    { icon: 'timer', value: stats.bestSprint || '–', label: 'best sprint' },
  ];

  return (
    <div className="home">
      <section className="hero">
        <div className="hero-copy">
          <h1 className="hero-title">Practice English out loud</h1>
          <p className="hero-sub">
            Talk to your tutor, read sentences and drill tricky words. You get scored and corrected as you speak.
          </p>
          <div className="hero-cta">
            <button type="button" className="btn solid lg" onClick={() => onOpen('talk')}>
              <Icon name="mic" size={20} /> Start speaking
            </button>
            <button type="button" className="btn ghost lg" onClick={onMicCheck}>
              <Icon name="activity" size={20} /> Check my mic
            </button>
          </div>
        </div>
        <div className="hero-robot">
          <RobotAvatar size={148} state="idle" label="Your speaking coach" />
        </div>
        <ul className="hero-stats">
          {tiles.map((t) => (
            <li key={t.label}>
              <span className="stat-ic"><Icon name={t.icon} size={18} /></span>
              <b>{t.value}</b>
              <span>{t.label}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="section-head">
        <div className="section-title">
          <h2>Practice modes</h2>
          <span className="count">{shown.length} of {visible.length}</span>
        </div>
        <div className="section-tools">
          <label className="search">
            <Icon name="search" size={18} />
            <input
              type="search"
              placeholder="Search practice modes"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search practice modes"
            />
            {query && (
              <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Clear search">
                <Icon name="x" size={14} strokeWidth={2.6} />
              </button>
            )}
          </label>
          <button type="button" className="btn ghost" onClick={onCustomize}>
            <Icon name="grid" size={18} /> Customize
          </button>
        </div>
      </div>

      <div className="card-grid">
        {shown.map((m, i) => {
          const isPinned = pinned.includes(m.key);
          return (
            <article
              key={m.key}
              className={'fcard' + (m.premium ? ' premium' : '')}
              data-accent={m.accent}
              style={{ '--i': i }}
              onClick={() => onOpen(m.key)}
            >
              <div className="fcard-top">
                <span className="ftile"><Icon name={m.icon} size={26} /></span>
                <div className="fcard-actions">
                {m.badge && <span className="ai-pill"><Icon name="sparkle" size={13} /> {m.badge}</span>}
                <button
                  type="button"
                  className={'pin' + (isPinned ? ' on' : '')}
                  aria-pressed={isPinned}
                  aria-label={(isPinned ? 'Unpin ' : 'Pin ') + m.title}
                  title={isPinned ? 'Unpin from the top' : 'Pin to the top'}
                  onClick={(e) => { e.stopPropagation(); onTogglePin(m.key); }}
                >
                  <Icon name="star" size={18} />
                </button>
                </div>
              </div>
              <h3>{m.title}</h3>
              <p>{m.blurb}</p>
              <div className="fcard-tags">
                {cardTags(m.key, stats, weakCount, micOk).map((t) => <Tag key={t.text} {...t} />)}
              </div>
              <button
                type="button"
                className="btn solid fcard-cta"
                onClick={(e) => { e.stopPropagation(); onOpen(m.key); }}
              >
                Start <Icon name="arrow-right" size={18} />
              </button>
            </article>
          );
        })}
      </div>

      {shown.length === 0 && (
        <div className="empty">
          <p>No modes match “{query}”.</p>
          <button type="button" className="btn ghost" onClick={() => setQuery('')}>Clear search</button>
        </div>
      )}
    </div>
  );
}
