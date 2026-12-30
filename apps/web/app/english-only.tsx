import { isRightToLeft } from '../lib/i18n';
import { getT } from '../lib/i18n-server';

/** Shown on pages that are not translated (the guide and the legal pages), to visitors using another language. */
export async function EnglishOnly() {
  const t = await getT();
  if (t.language === 'en') return null;
  return <p className="muted-line" dir={isRightToLeft(t.language) ? 'rtl' : 'ltr'}>{t('This page is available in English only.')}</p>;
}
