'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { languages, type Language } from '../lib/i18n';
import { setLanguageAction } from '../lib/language-action';

type Offered = Exclude<Language, 'en'>;

/** Written in the language being offered, since the page itself is still in English. */
const offers: Record<Offered, { text: string; yes: string }> = {
  hi: { text: 'Superstar हिन्दी में भी उपलब्ध है।', yes: 'हिन्दी में देखें' },
  es: { text: 'Superstar también está disponible en español.', yes: 'Ver en español' },
  fr: { text: 'Superstar est aussi disponible en français.', yes: 'Afficher en français' },
  de: { text: 'Superstar gibt es auch auf Deutsch.', yes: 'Auf Deutsch anzeigen' },
  pt: { text: 'O Superstar também está disponível em português.', yes: 'Ver em português' },
  id: { text: 'Superstar juga tersedia dalam Bahasa Indonesia.', yes: 'Tampilkan dalam Bahasa Indonesia' },
  ja: { text: 'Superstarは日本語でもご利用いただけます。', yes: '日本語で表示' },
  ar: { text: 'يتوفر Superstar أيضًا باللغة العربية.', yes: 'العرض بالعربية' },
};

/** The main language of the country a time zone belongs to, for visitors whose device is set to English. */
const zones: [RegExp, Offered][] = [
  [/^Asia\/(Kolkata|Calcutta)$/, 'hi'],
  [/^(Europe\/Madrid|Atlantic\/Canary|Africa\/Ceuta|America\/(Mexico_City|Monterrey|Merida|Cancun|Chihuahua|Ciudad_Juarez|Hermosillo|Mazatlan|Tijuana|Bogota|Lima|Santiago|Punta_Arenas|Buenos_Aires|Argentina\/.+|Caracas|Guayaquil|Montevideo|Asuncion|La_Paz|Guatemala|Costa_Rica|Panama|El_Salvador|Tegucigalpa|Managua|Havana|Santo_Domingo|Puerto_Rico))$/, 'es'],
  [/^(Europe\/(Paris|Monaco)|Africa\/(Abidjan|Dakar|Bamako|Conakry|Lome|Niamey|Ouagadougou|Porto-Novo|Libreville|Brazzaville|Kinshasa|Douala)|Indian\/Reunion|America\/(Martinique|Guadeloupe|Cayenne))$/, 'fr'],
  [/^Europe\/(Berlin|Busingen|Vienna|Zurich|Vaduz)$/, 'de'],
  [/^(Europe\/Lisbon|Atlantic\/(Azores|Madeira)|Africa\/(Luanda|Maputo)|America\/(Sao_Paulo|Bahia|Fortaleza|Recife|Belem|Manaus|Cuiaba|Campo_Grande|Porto_Velho|Boa_Vista|Rio_Branco|Maceio|Araguaina|Santarem|Noronha))$/, 'pt'],
  [/^Asia\/(Jakarta|Pontianak|Makassar|Jayapura)$/, 'id'],
  [/^Asia\/Tokyo$/, 'ja'],
  [/^(Asia\/(Riyadh|Dubai|Qatar|Kuwait|Bahrain|Muscat|Baghdad|Amman|Beirut|Damascus|Aden|Gaza|Hebron)|Africa\/(Cairo|Tripoli|Khartoum|Algiers|Tunis|Casablanca))$/, 'ar'],
];

function suggested(): Offered | null {
  const codes = navigator.languages.map((tag) => tag.toLowerCase().split('-')[0]);
  const own = codes.find((code): code is Offered => code !== 'en' && Object.hasOwn(offers, code!));
  if (own) return own;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zones.find(([pattern]) => pattern.test(zone))?.[1] ?? null;
}

/** On a first visit, offers the visitor's own language. Either answer is remembered, so it asks once. */
export function LanguageOffer() {
  const router = useRouter();
  const [offer, setOffer] = useState<Offered | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => { try { setOffer(suggested()); } catch { /* an old browser: the picker is still there */ } }, []);
  if (!offer) return null;
  const choose = (language: Language) => start(async () => {
    await setLanguageAction(language);
    router.refresh();
    setOffer(null);
  });
  return (
    <aside className="language-offer" aria-label="Language" lang={offer} dir={offer === 'ar' ? 'rtl' : 'ltr'}>
      <p>{offers[offer].text}</p>
      <div>
        <button type="button" className="btn btn-primary" disabled={pending} onClick={() => choose(offer)}>{offers[offer].yes}</button>
        <button type="button" className="btn" lang="en" disabled={pending} onClick={() => choose('en')}>{languages[0].name}</button>
      </div>
    </aside>
  );
}
