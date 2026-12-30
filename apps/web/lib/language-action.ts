'use server';

import { cookies } from 'next/headers';
import { languageCookie, parseLanguage } from './i18n';

/** Saved by the server, because Apple's browser deletes cookies set by a page's script after a week. */
export async function setLanguageAction(language: string) {
  (await cookies()).set(languageCookie, parseLanguage(language), { path: '/', maxAge: 31_536_000, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' && !!process.env.APP_URL?.startsWith('https:') });
}
