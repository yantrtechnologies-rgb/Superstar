import Link from 'next/link';
import type { ReactNode } from 'react';

/** Guide text with **bold**, `code` and [links](/path). */
export function Rich({ text }: { text: string }) {
  return text.split(/(\*\*.+?\*\*|`.+?`|\[.+?\]\(.+?\))/).map((part, index): ReactNode => {
    if (part.startsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
    const link = /^\[(.+?)\]\((.+?)\)$/.exec(part);
    return link ? <Link key={index} href={link[2]!}>{link[1]}</Link> : part;
  });
}
