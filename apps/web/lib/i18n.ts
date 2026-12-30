import { createElement, Fragment, type ReactNode } from 'react';
import { patterns } from './i18n-words';

export { msg } from './msg';

/**
 * Languages. The English text is the key: t('Create workspace') looks the sentence up in messages/<language>.json and
 * falls back to English, so a missing translation never breaks a page. scripts/i18n.mjs collects the sentences, and
 * scripts/i18n.test.mjs fails when a language is incomplete.
 */
export const languages = [
  { code: 'en', name: 'English', locale: 'en' },
  { code: 'hi', name: 'हिन्दी', locale: 'hi-IN-u-nu-latn' },
  { code: 'es', name: 'Español', locale: 'es' },
  { code: 'fr', name: 'Français', locale: 'fr' },
  { code: 'de', name: 'Deutsch', locale: 'de' },
  { code: 'pt', name: 'Português (Brasil)', locale: 'pt-BR' },
  { code: 'id', name: 'Bahasa Indonesia', locale: 'id' },
  { code: 'ja', name: '日本語', locale: 'ja' },
  { code: 'ar', name: 'العربية', locale: 'ar-u-nu-latn' },
] as const;
export type Language = (typeof languages)[number]['code'];
export type Dictionary = Record<string, string>;

/** Remembers the language the visitor chose. Without it the site is in English and offers the visitor's own language. */
export const languageCookie = 'superstar_language';

export function parseLanguage(value: unknown): Language {
  return languages.find(({ code }) => code === value)?.code ?? 'en';
}

export function isRightToLeft(language: Language) {
  return language === 'ar';
}

const matchers = patterns.map((pattern) => {
  const names = [...pattern.matchAll(/\{(\w+)\}/g)].map((match) => match[1]!);
  const source = pattern.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '(.+?)');
  return { pattern, names, test: new RegExp(`^${source}$`) };
});

function matchPattern(text: string, dictionary: Dictionary): ReactNode {
  for (const { pattern, names, test } of matchers) {
    const match = Object.hasOwn(dictionary, pattern) && test.exec(text);
    if (match) return fill(dictionary[pattern]!, Object.fromEntries(names.map((name, index) => [name, match[index + 1]!])));
  }
  return text;
}

type Plain = string | number;
type Rich = ReactNode | ((children: ReactNode) => ReactNode);

/**
 * t('Hello {name}', { name }) fills in values. t('Read the <a>guide</a>', { a: (text) => <Link …>{text}</Link> }) puts
 * part of a sentence inside an element, so translators can move it.
 */
export interface Translate {
  (text: string, values?: Record<string, Plain>): string;
  (text: string, values: Record<string, Rich>): ReactNode;
  language: Language;
  /** For Intl date and number formatting. */
  locale: string;
}

function fill(text: string, values: Record<string, Rich>): ReactNode {
  type Frame = { tag: string | null; parts: ReactNode[] };
  const stack: Frame[] = [{ tag: null, parts: [] }];
  let end = 0;
  for (const match of text.matchAll(/\{(\w+)\}|<(\w+)>|<\/(\w+)>/g)) {
    const [whole, value, open, close] = match;
    const name = (value ?? open ?? close)!;
    if (!Object.hasOwn(values, name)) continue;
    const top = stack[stack.length - 1]!;
    if (close !== undefined && (top.tag !== close || stack.length === 1)) continue;
    if (match.index > end) top.parts.push(text.slice(end, match.index));
    end = match.index + whole.length;
    if (value !== undefined) {
      const item = values[value];
      top.parts.push(typeof item === 'function' ? item(null) : item);
    } else if (open !== undefined) stack.push({ tag: open, parts: [] });
    else {
      stack.pop();
      const wrap = values[name];
      const inner = join(top.parts);
      stack[stack.length - 1]!.parts.push(typeof wrap === 'function' ? wrap(inner) : inner);
    }
  }
  const last = stack.pop()!;
  if (end < text.length) last.parts.push(text.slice(end));
  // An element left open by a faulty translation still shows its text.
  return join([...stack.flatMap(({ parts }) => parts), ...last.parts]);
}

function join(parts: ReactNode[]): ReactNode {
  if (parts.every((part) => typeof part === 'string' || typeof part === 'number')) return parts.join('');
  return createElement(Fragment, null, ...parts);
}

export function createTranslate(language: Language, dictionary: Dictionary): Translate {
  const translate = (text: string, values?: Record<string, Rich>) => {
    if (!values && language !== 'en' && !Object.hasOwn(dictionary, text)) return matchPattern(text, dictionary);
    const found = Object.hasOwn(dictionary, text) ? dictionary[text]! : text;
    return values ? fill(found, values) : found;
  };
  return Object.assign(translate, {
    language, locale: languages.find(({ code }) => code === language)!.locale,
  }) as unknown as Translate;
}
