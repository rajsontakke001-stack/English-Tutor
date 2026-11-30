import { useState, useEffect, useMemo } from 'react';
import Icon from './Icon';
import { MODES } from '../lib/modes';

// "Choose modes" multiselect: pick which practice cards appear on the home screen.
// Changes are kept in a draft until you press Apply; Cancel (or Esc) throws them away.
export default function ModePicker({ visible, onApply, onClose }) {
  const [draft, setDraft] = useState(visible);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const q = query.trim().toLowerCase();
  const rows = useMemo(
    () => MODES.filter((m) => !q || m.title.toLowerCase().includes(q) || m.blurb.toLowerCase().includes(q)),
    [q]
  );
  const allOn = draft.length === MODES.length;

  const toggle = (key) =>
    setDraft((d) => (d.includes(key) ? d.filter((k) => k !== key) : [...d, key]));

  return (
    <div className="settings-overlay" onClick={onClose}>
      <div className="settings-panel picker" role="dialog" aria-modal="true" aria-labelledby="picker-title" onClick={(e) => e.stopPropagation()}>
        <div className="picker-head">
          <h2 id="picker-title">Choose modes</h2>
          <button
            type="button"
            className="btn solid mini"
            onClick={() => setDraft(allOn ? [] : MODES.map((m) => m.key))}
          >
            {allOn ? 'Clear all' : 'Select all'}
          </button>
        </div>
        <p className="picker-sub">{draft.length} of {MODES.length} shown on your home screen</p>

        <label className="search">
          <Icon name="search" size={18} />
          <input
            type="search"
            placeholder="Search modes"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search modes"
          />
          {query && (
            <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Clear search">
              <Icon name="x" size={14} strokeWidth={2.6} />
            </button>
          )}
        </label>

        <ul className="pick-list">
          {rows.map((m) => {
            const on = draft.includes(m.key);
            return (
              <li key={m.key}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  className={'pick-row' + (on ? ' on' : '')}
                  onClick={() => toggle(m.key)}
                >
                  <span className="pick-check">{on && <Icon name="check" size={16} strokeWidth={3} />}</span>
                  <span className="ftile sm" data-accent={m.accent}><Icon name={m.icon} size={18} /></span>
                  <span className="pick-label">{m.title}</span>
                </button>
              </li>
            );
          })}
          {rows.length === 0 && <li className="pick-empty">No modes match “{query}”.</li>}
        </ul>

        <div className="picker-actions">
          <button type="button" className="btn solid" onClick={() => onApply(draft)} disabled={!draft.length}>
            Apply
          </button>
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        </div>
        {!draft.length && <p className="picker-hint">Keep at least one mode selected.</p>}
      </div>
    </div>
  );
}
