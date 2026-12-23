import type { Currency } from '@cadencedesk/data';

/** Remembers whether to show rupee or dollar prices. Set by the page script below and by CurrencyButton. */
export const currencyCookie = 'superstar_currency';

export function parseCurrency(value: unknown): Currency {
  return value === 'USD' ? 'USD' : 'INR';
}

/**
 * Runs before anything is drawn: picks the currency from the cookie, or from the device's time zone on a first visit
 * (India sees rupees, everywhere else dollars), and marks <html data-currency> so CSS shows the right prices.
 * Dollar prices are only on the page when dollar plans are set up, so this is harmless without them.
 */
export const currencyMark = `try{var c=(document.cookie.match(/(?:^|; )${currencyCookie}=(INR|USD)/)||[])[1];if(!c){c=/^Asia\\/(Kolkata|Calcutta)$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone)?'INR':'USD';document.cookie='${currencyCookie}='+c+'; Path=/; Max-Age=31536000; SameSite=Lax'}document.documentElement.setAttribute('data-currency',c)}catch(e){}`;
