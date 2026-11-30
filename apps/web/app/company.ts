/** The business that operates Superstar, as registered and verified with Meta. Shown in the footer and legal pages. */
export const company = {
  legalName: 'XOLNET TECHNOLOGIES PRIVATE LIMITED',
  shortName: 'Xolnet Technologies',
  cin: 'U62090OD2026PTC056154',
  address: 'Pragati Vihar, Ainthapali, Sambalpur 768004, Odisha, India',
  email: 'xolnettechnologies@gmail.com',
  website: 'https://www.xolnet.in/',
} as const;

/** The public address of this site, for absolute links in metadata, the sitemap and robots.txt. */
export function siteUrl() {
  try {
    return new URL(process.env.APP_URL ?? 'https://superstar.xolnet.in').origin;
  } catch {
    return 'https://superstar.xolnet.in';
  }
}
