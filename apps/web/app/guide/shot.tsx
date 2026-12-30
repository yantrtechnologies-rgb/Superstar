'use client';

import { useRef } from 'react';
import { useT } from '../../lib/i18n-client';

/** A guide picture. Pressing it opens a larger, scrollable copy, because desktop screens are hard to read on a phone. */
export function Shot({ src, alt, width, height }: { src: string; alt: string; width: number; height: number }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  // Desktop screens are captured at 1.25 times their real size, phone screens at twice.
  const shown = width / (height === width * 2 ? 2 : 1.25);
  return (
    <figure className="guide-shot">
      <button type="button" onClick={() => dialog.current?.showModal()} aria-label={t('Enlarge picture: {alt}', { alt })} style={{ maxWidth: shown }}>
        <img src={src} alt={alt} width={width} height={height} loading="lazy" />
      </button>
      <dialog ref={dialog} className="guide-zoom" aria-label={alt}>
        <button type="button" className="btn" onClick={() => dialog.current?.close()}>{t('Close')}</button>
        <div><img src={src} alt="" width={width} height={height} loading="lazy" style={{ width: shown }} /></div>
      </dialog>
    </figure>
  );
}
