// The practice modes: single source of truth for the dashboard cards,
// the "Choose modes" picker and the mode switcher.
// `accent` picks the colour of the card's icon tile (see [data-accent] in App.css).
export const MODES = [
  { key: 'talk', title: 'Speak freely', icon: 'chat', accent: 'blue',
    blurb: 'Chat out loud with your AI tutor. It answers, speaks back and corrects your grammar.' },
  { key: 'translate', title: 'Word Translator', short: 'Translator', icon: 'globe', accent: 'cyan', badge: 'Free',
    blurb: 'Type "good morning" and see it in Hindi, Marathi and 30+ other languages, with pronunciation and voice.' },
  { key: 'learn', title: 'AI Word Meaning & Voice Learning', short: 'Word meaning', icon: 'globe', accent: 'orchid', badge: 'Free',
    blurb: 'Type any word or sentence, pick a language, and get the meaning, pronunciation and examples, read aloud.' },
  { key: 'words', title: 'Word practice', icon: 'letters', accent: 'green',
    blurb: 'Say one word at a time and get an accuracy score. Choose your level.' },
  { key: 'read', title: 'Read paragraphs', icon: 'book', accent: 'violet',
    blurb: 'Read a sentence aloud and watch each word light up as you say it.' },
  { key: 'twisters', title: 'Tongue twisters', icon: 'waves', accent: 'cyan',
    blurb: 'Warm up your mouth with fast, tricky phrases and beat your score.' },
  { key: 'weak', title: 'Weak words', icon: 'target', accent: 'coral',
    blurb: 'Drill the words you keep missing until they stick.' },
  { key: 'sprint', title: '60s sprint', icon: 'timer', accent: 'amber',
    blurb: 'Say as many words correctly as you can before the clock runs out.' },
  { key: 'record', title: 'Record and compare', icon: 'record', accent: 'indigo',
    blurb: 'Record yourself, then play it back next to a native voice.' },
];

export const MODE_KEYS = MODES.map((m) => m.key);
export const getMode = (key) => MODES.find((m) => m.key === key);
