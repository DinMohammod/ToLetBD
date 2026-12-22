import { createContext, useContext } from 'react';
import bn from './locales/bn.json';
import en from './locales/en.json';

/**
 * Lightweight i18n: two dictionaries (English, Bangla), the choice kept in localStorage.
 * Keys are dotted paths ("nav.browse"); "{name}" in a string is filled from vars.
 * A missing Bangla string falls back to English, a missing key to the key itself.
 */
export const LANGS = ['en', 'bn'];
const DICTS = { en, bn };
const STORAGE_KEY = 'toletbd.lang';

let currentLang = 'en';

export function initialLang() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (LANGS.includes(saved)) return saved;
  } catch {
    // storage can be unavailable (private mode); English then
  }
  return 'en';
}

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

/** Picks the active language from a { en, bn } label (catalog names, statuses). */
export const pickLabel = (label) => label?.[currentLang] || label?.en || label?.bn || '';

export const I18nContext = createContext(null);

/** { lang, setLang, t } — t('nav.browse'), t('home.results', { count: 3 }). */
export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
