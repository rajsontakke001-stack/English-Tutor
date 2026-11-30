// Two flavours of the soft-glass theme: Daylight (default, bright sky blue) and
// Twilight (deep navy). Stored locally so it sticks between visits.
const KEY = 'cv_theme_v2';

export function loadTheme() {
  try {
    return localStorage.getItem(KEY) === 'night' ? 'night' : 'day';
  } catch {
    return 'day';
  }
}

export function saveTheme(t) {
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* ignore */
  }
}
