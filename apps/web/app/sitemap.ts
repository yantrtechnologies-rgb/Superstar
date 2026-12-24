import type { MetadataRoute } from 'next';
import { siteUrl } from './company';
import { guideTopics } from './guide/topics';

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  return [
    { path: '/', priority: 1, changeFrequency: 'weekly' as const },
    { path: '/pricing', priority: 0.8, changeFrequency: 'monthly' as const },
    { path: '/guide', priority: 0.7, changeFrequency: 'monthly' as const },
    ...guideTopics.map(({ slug }) => ({ path: `/guide/${slug}`, priority: 0.6, changeFrequency: 'monthly' as const })),
    { path: '/contact', priority: 0.5, changeFrequency: 'yearly' as const },
    { path: '/legal/privacy', priority: 0.3, changeFrequency: 'yearly' as const },
    { path: '/legal/terms', priority: 0.3, changeFrequency: 'yearly' as const },
    { path: '/legal/refunds', priority: 0.3, changeFrequency: 'yearly' as const },
    { path: '/legal/data-deletion', priority: 0.3, changeFrequency: 'yearly' as const },
  ].map(({ path, priority, changeFrequency }) => ({ url: base + path, priority, changeFrequency }));
}
