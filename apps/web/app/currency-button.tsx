'use client';

import type { Currency } from '@cadencedesk/data';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { currencyCookie } from '../lib/currency';

/** Switches between rupee and dollar prices and remembers the choice for a year. */
export function CurrencyButton({ to, children }: { to: Currency; children: ReactNode }) {
  const router = useRouter();
  return (
    <button type="button" className="currency-button" onClick={() => {
      document.cookie = `${currencyCookie}=${to}; Path=/; Max-Age=31536000; SameSite=Lax`;
      document.documentElement.setAttribute('data-currency', to);
      router.refresh();
    }}>{children}</button>
  );
}
