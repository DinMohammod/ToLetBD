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

  const setLang = useCallback((next) => {
    persistLang(next);
    setLangState(next);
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
