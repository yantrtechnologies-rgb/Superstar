import { cookies } from 'next/headers';
import { cache } from 'react';
import clientKeys from '../messages/client-keys.json';
import { createTranslate, languageCookie, parseLanguage, type Dictionary, type Language } from './i18n';

const dictionaries: Record<Exclude<Language, 'en'>, () => Promise<{ default: Dictionary }>> = {
  hi: () => import('../messages/hi.json'),
  es: () => import('../messages/es.json'),
  fr: () => import('../messages/fr.json'),
  de: () => import('../messages/de.json'),
  pt: () => import('../messages/pt.json'),
  id: () => import('../messages/id.json'),
  ja: () => import('../messages/ja.json'),
  ar: () => import('../messages/ar.json'),
};

export const getLanguage = cache(async (): Promise<Language> => parseLanguage((await cookies()).get(languageCookie)?.value));

async function dictionary(language: Language): Promise<Dictionary> {
  return language === 'en' ? {} : (await dictionaries[language]()).default;
}

/** The translate function for this request's language. */
export const getT = cache(async () => {
  const language = await getLanguage();
  return createTranslate(language, await dictionary(language));
});

/** Only the sentences the browser-side components use, so pages stay small. */
export async function clientDictionary(language: Language): Promise<Dictionary> {
  const all = await dictionary(language);
  return Object.fromEntries((clientKeys as string[]).flatMap((key) => (Object.hasOwn(all, key) ? [[key, all[key]!]] : [])));
}
