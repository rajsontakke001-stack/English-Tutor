// Remembers which practice modes are shown on the home screen and which are
// pinned to the top. Local only (localStorage); fails quietly if unavailable.
import { MODE_KEYS } from './modes';

const KEY = 'cv_dash_v1';
// The modes that existed before `known` was tracked. Anything newer is added automatically.
const LEGACY_KEYS = ['talk', 'words', 'read', 'twisters', 'weak', 'sprint', 'record'];

export function loadDash() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || '{}');
    let visible = Array.isArray(p.visible) ? p.visible.filter((k) => MODE_KEYS.includes(k)) : [];
    const pinned = Array.isArray(p.pinned) ? p.pinned.filter((k) => MODE_KEYS.includes(k)) : [];
    if (visible.length) {
      // New modes added in an update show up once, even if the home screen was customised before.
      const known = Array.isArray(p.known) ? p.known : LEGACY_KEYS;
      const fresh = MODE_KEYS.filter((k) => !known.includes(k) && !visible.includes(k));
      visible = MODE_KEYS.filter((k) => visible.includes(k) || fresh.includes(k));
    }
    return { visible: visible.length ? visible : [...MODE_KEYS], pinned };
  } catch {
    return { visible: [...MODE_KEYS], pinned: [] };
  }
}

export function saveDash(d) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...d, known: MODE_KEYS }));
  } catch {
    /* ignore */
  }
}
