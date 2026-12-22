import { createContext, useContext } from 'react';
import bn from './locales/bn.json';
import bnPhrases from './locales/bn.phrases.json';
import en from './locales/en.json';

/**
 * Lightweight i18n with two ways to translate:
 * - t('nav.browse'): dotted keys in locales/en.json and bn.json (navigation, home, browse);
 * - msg('Owner Dashboard'): the English text is the key; locales/bn.phrases.json gives the Bangla.
 * A missing Bangla string falls back to English. The choice is kept in localStorage.
 */
export const LANGS = ['en', 'bn'];
const DICTS = { en, bn };
const STORAGE_KEY = 'toletbd.lang';

export function initialLang() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (LANGS.includes(saved)) return saved;
  } catch {
    // storage can be unavailable (private mode); English then
  }
  return 'en';
}

// Read once at start-up, before other modules build their labels (a language change reloads the page).
let currentLang = typeof window === 'undefined' ? 'en' : initialLang();

export function persistLang(lang) {
  currentLang = lang;
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // ignore
  }
  document.documentElement.lang = lang;
}

/** The active language, for plain helpers that can't use hooks (catalog labels, page titles). */
export const getLang = () => currentLang;
export const setCurrentLang = (lang) => {
  currentLang = lang;
};

const lookup = (dict, key) => key.split('.').reduce((o, k) => (o == null ? o : o[k]), dict);

export function translate(lang, key, vars) {
  let s = lookup(DICTS[lang], key);
  if (typeof s !== 'string') s = lookup(DICTS.en, key);
  if (typeof s !== 'string') return key;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m) : s;
}

/** For non-React code: translate with the active language. */
export const tr = (key, vars) => translate(currentLang, key, vars);

/** Numbers in messages follow the language: 3 -> "৩" in Bangla. */
const formatVar = (v) =>
  typeof v === 'number' ? v.toLocaleString(currentLang === 'bn' ? 'bn-BD' : 'en-IN') : (v ?? '');

/**
 * Source-text translation: msg('Owner Dashboard') returns the Bangla phrase when Bangla is chosen
 * (from locales/bn.phrases.json) and the English text otherwise, or when no translation exists yet.
 * "{name}" placeholders are filled from vars: msg('Page {page} of {pages}', { page, pages }).
 */
export function msg(text, vars) {
  if (typeof text !== 'string') return text;
  const s = currentLang === 'bn' ? (bnPhrases[text] ?? text) : text;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? formatVar(vars[k]) : m)) : s;
}

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`);

// Phrasebook entries with placeholders, used as patterns: "Please wait {seconds} seconds..."
// matches "Please wait 37 seconds..." and the number is carried into the Bangla text.
let patterns;
function phrasePatterns() {
  if (patterns) return patterns;
  patterns = Object.keys(bnPhrases)
    .filter((k) => /\{\w+\}/.test(k))
    .map((k) => ({
      key: k,
      names: [...k.matchAll(/\{(\w+)\}/g)].map((m) => m[1]),
      re: new RegExp(
        `^${k
          .split(/\{\w+\}/)
          .map(escapeRegExp)
          .join('(.+?)')}$`,
      ),
    }));
  return patterns;
}

/**
 * Translates finished text from outside the app's code (server errors, validation messages,
 * notification titles): an exact phrasebook match, else a placeholder pattern, else unchanged.
 */
export function translateText(text) {
  if (typeof text !== 'string' || currentLang !== 'bn') return text;
  if (bnPhrases[text]) return bnPhrases[text];
  for (const p of phrasePatterns()) {
    const m = p.re.exec(text);
    if (m) {
      const vars = Object.fromEntries(
        p.names.map((n, i) => [n, /^\d+$/.test(m[i + 1]) ? Number(m[i + 1]) : m[i + 1]]),
      );
      return msg(p.key, vars);
    }
  }
  return text;
}

/** Picks the active language from a { en, bn } label (catalog names, statuses). */
export const pickLabel = (label) => label?.[currentLang] || label?.en || label?.bn || '';

export const I18nContext = createContext(null);

/** { lang, setLang, t } — t('nav.browse'), t('home.results', { count: 3 }). */
export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
