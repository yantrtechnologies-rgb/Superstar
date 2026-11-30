import type { MetadataRoute } from 'next';
import { siteUrl } from './company';

/** Public pages may be indexed; the app, sign-in flows, client links and APIs may not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/app', '/api/', '/connect/', '/review/', '/login', '/signup'] }],
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
