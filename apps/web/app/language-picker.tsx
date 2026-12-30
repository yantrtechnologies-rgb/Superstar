'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { languages } from '../lib/i18n';
import { useT } from '../lib/i18n-client';
import { setLanguageAction } from '../lib/language-action';

/** Changes the language of the whole site and app, and remembers it for a year. */
export function LanguagePicker({ id }: { id: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="language-picker">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></svg>
      <label className="sr-only" htmlFor={id}>{t('Display language')}</label>
      <select id={id} key={t.language} defaultValue={t.language} disabled={pending} onChange={(event) => {
        const language = event.target.value;
        start(async () => { await setLanguageAction(language); router.refresh(); });
      }}>
        {languages.map(({ code, name }) => <option key={code} value={code} lang={code}>{name}</option>)}
      </select>
    </div>
  );
}
