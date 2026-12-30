'use client';

import { useEffect, useState } from 'react';
import { isNativeApp, nativeShare } from '../../../../lib/native';
import { useT } from '../../../../lib/i18n-client';

/** In the Android/iOS app: share a published post's link through the phone's share sheet. */
export function ShareButton({ url, title }: { url: string; title: string }) {
  const t = useT();
  const [native, setNative] = useState(false);
  useEffect(() => setNative(isNativeApp()), []);
  if (!native) return null;
  return <button type="button" className="btn" onClick={() => void nativeShare({ title, url })}>{t('Share')}</button>;
}
