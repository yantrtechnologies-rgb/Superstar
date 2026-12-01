'use client';

import { useEffect } from 'react';

/** Presses the form's button once, so the person goes straight to Google without an extra tap. */
export function AutoSubmit({ formId }: { formId: string }) {
  useEffect(() => {
    const key = `superstar-auto:${formId}:${window.location.search}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    (document.getElementById(formId) as HTMLFormElement | null)?.requestSubmit();
  }, [formId]);
  return null;
}