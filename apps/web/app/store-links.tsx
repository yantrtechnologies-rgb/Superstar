import { msg } from '../lib/i18n';
import { getT } from '../lib/i18n-server';

const stores = [
  [msg('iPhone and iPad'), 'App Store', 'https://apps.apple.com/app/id6851713675'],
  ['Android', 'Google Play', 'https://play.google.com/store/apps/details?id=in.xolnet.superstar'],
] as const;

/**
 * Where to get the phone apps. Hidden inside the apps themselves (globals.css): the apps show these same pages, and
 * Apple does not allow an iPhone app to point to another app store.
 */
export async function StoreLinks() {
  const t = await getT();
  return (
    <ul className="store-links" aria-label={t('Get the phone app')}>
      {stores.map(([device, store, href]) => (
        <li key={store}><a href={href} target="_blank" rel="noopener"><small>{t(device)}</small> <strong>{store}</strong></a></li>
      ))}
    </ul>
  );
}
