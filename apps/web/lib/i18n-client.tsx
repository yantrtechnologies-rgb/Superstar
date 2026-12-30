'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createTranslate, type Dictionary, type Language, type Translate } from './i18n';

const TranslateContext = createContext<Translate>(createTranslate('en', {}));

export function LanguageProvider({ language, dictionary, children }: { language: Language; dictionary: Dictionary; children: ReactNode }) {
  const translate = useMemo(() => createTranslate(language, dictionary), [language, dictionary]);
  return <TranslateContext value={translate}>{children}</TranslateContext>;
}

/** The translate function for components that run in the browser. */
export function useT() {
  return useContext(TranslateContext);
}
