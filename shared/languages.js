// Languages offered by the Word Translator and "AI Word Meaning & Voice Learning".
// Plain data, shared by the browser UI AND the backend (api/*.js), so both always agree.
//   code   – our short code (also what the API receives)
//   name / native – English name and name in its own script
//   speech – BCP-47 tag used to look for a *device* voice (speechSynthesis)
//   gt     – code the translation services use, when it differs from `code`
//   tts    – language code of the free server voice (/api/tts); null = no server voice
//   rtl    – right-to-left script
export const LANGUAGES = [
  { code: 'mr', name: 'Marathi', native: 'मराठी', speech: 'mr-IN', tts: 'mr' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', speech: 'hi-IN', tts: 'hi' },
  { code: 'en', name: 'English', native: 'English', speech: 'en-IN', tts: 'en' },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી', speech: 'gu-IN', tts: 'gu' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', speech: 'bn-IN', tts: 'bn' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்', speech: 'ta-IN', tts: 'ta' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు', speech: 'te-IN', tts: 'te' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ', speech: 'kn-IN', tts: 'kn' },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം', speech: 'ml-IN', tts: 'ml' },
  { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', speech: 'pa-IN', tts: 'pa' },
  { code: 'ur', name: 'Urdu', native: 'اردو', speech: 'ur-PK', tts: 'ur', rtl: true },
  { code: 'ne', name: 'Nepali', native: 'नेपाली', speech: 'ne-NP', tts: 'ne' },
  { code: 'or', name: 'Odia', native: 'ଓଡ଼ିଆ', speech: 'or-IN', tts: null },
  { code: 'as', name: 'Assamese', native: 'অসমীয়া', speech: 'as-IN', tts: null },
  { code: 'sa', name: 'Sanskrit', native: 'संस्कृतम्', speech: 'sa-IN', tts: null },
  { code: 'si', name: 'Sinhala', native: 'සිංහල', speech: 'si-LK', tts: 'si' },
  { code: 'es', name: 'Spanish', native: 'Español', speech: 'es-ES', tts: 'es' },
  { code: 'fr', name: 'French', native: 'Français', speech: 'fr-FR', tts: 'fr' },
  { code: 'de', name: 'German', native: 'Deutsch', speech: 'de-DE', tts: 'de' },
  { code: 'it', name: 'Italian', native: 'Italiano', speech: 'it-IT', tts: 'it' },
  { code: 'pt', name: 'Portuguese', native: 'Português', speech: 'pt-BR', tts: 'pt' },
  { code: 'nl', name: 'Dutch', native: 'Nederlands', speech: 'nl-NL', tts: 'nl' },
  { code: 'ru', name: 'Russian', native: 'Русский', speech: 'ru-RU', tts: 'ru' },
  { code: 'uk', name: 'Ukrainian', native: 'Українська', speech: 'uk-UA', tts: 'uk' },
  { code: 'pl', name: 'Polish', native: 'Polski', speech: 'pl-PL', tts: 'pl' },
  { code: 'sv', name: 'Swedish', native: 'Svenska', speech: 'sv-SE', tts: 'sv' },
  { code: 'el', name: 'Greek', native: 'Ελληνικά', speech: 'el-GR', tts: 'el' },
  { code: 'tr', name: 'Turkish', native: 'Türkçe', speech: 'tr-TR', tts: 'tr' },
  { code: 'ar', name: 'Arabic', native: 'العربية', speech: 'ar-SA', tts: 'ar', rtl: true },
  { code: 'he', name: 'Hebrew', native: 'עברית', speech: 'he-IL', tts: 'iw', rtl: true },
  { code: 'fa', name: 'Persian', native: 'فارسی', speech: 'fa-IR', tts: null, rtl: true },
  { code: 'ja', name: 'Japanese', native: '日本語', speech: 'ja-JP', tts: 'ja' },
  { code: 'ko', name: 'Korean', native: '한국어', speech: 'ko-KR', tts: 'ko' },
  { code: 'zh', name: 'Chinese (Simplified)', native: '简体中文', speech: 'zh-CN', gt: 'zh-CN', tts: 'zh-CN' },
  { code: 'th', name: 'Thai', native: 'ไทย', speech: 'th-TH', tts: 'th' },
  { code: 'vi', name: 'Vietnamese', native: 'Tiếng Việt', speech: 'vi-VN', tts: 'vi' },
  { code: 'id', name: 'Indonesian', native: 'Bahasa Indonesia', speech: 'id-ID', tts: 'id' },
  { code: 'sw', name: 'Swahili', native: 'Kiswahili', speech: 'sw-KE', tts: 'sw' },
];

export const DEFAULT_LANGUAGE = 'mr';
export const MAX_INPUT_CHARS = 200;
export const MAX_TRANSLATE_CHARS = 500;

// Popular picks shown first in the Word Translator.
export const POPULAR_CODES = ['hi', 'mr', 'gu', 'bn', 'ta', 'te', 'kn', 'ml', 'pa', 'ur', 'es', 'fr', 'de', 'ar', 'ja', 'zh'];

// Google Translate domains that give each English accent (used by the free server voice).
export const TTS_DOMAINS = ['com', 'co.uk', 'com.au', 'co.in', 'ca', 'ie', 'co.za'];

export const getLanguage = (code) => LANGUAGES.find((l) => l.code === code) || LANGUAGES[0];
export const isSupportedLanguage = (code) => LANGUAGES.some((l) => l.code === code);
export const translateCode = (code) => (getLanguage(code).gt || code);
export const ttsCode = (code) => (isSupportedLanguage(code) ? getLanguage(code).tts : null);
export const ALL_TTS_CODES = Array.from(new Set(LANGUAGES.map((l) => l.tts).filter(Boolean)));
