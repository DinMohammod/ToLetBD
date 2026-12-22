import { Fragment, useCallback, useMemo, useState } from 'react';
import { I18nContext, initialLang, persistLang, setCurrentLang, translate } from './index';

/**
 * Holds the chosen language. Changing it re-renders the app from the top (keyed fragment), so
 * plain helpers such as catalog labels pick up the new language too. Server data and the signed-in
 * session live above this provider and are kept.
 */
export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    const l = initialLang();
    setCurrentLang(l);
    document.documentElement.lang = l;
    return l;
  });

  // Some labels are built once when the app loads, so a language change reloads the page; the
  // signed-in session and the current address are kept.
  const setLang = useCallback((next) => {
    persistLang(next);
    setLangState(next);
    window.location.reload();
  }, []);

  const value = useMemo(
    () => ({ lang, setLang, t: (key, vars) => translate(lang, key, vars) }),
    [lang, setLang],
  );

  return (
    <I18nContext.Provider value={value}>
      <Fragment key={lang}>{children}</Fragment>
    </I18nContext.Provider>
  );
}
