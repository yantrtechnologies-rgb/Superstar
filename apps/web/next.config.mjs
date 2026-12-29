const reviewHeaders = [
  { key: 'Cache-Control', value: 'private, no-store' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
];

const config = {
  experimental: { serverActions: { bodySizeLimit: '22mb' } },
  outputFileTracingIncludes: {
    '/*': ['../../node_modules/.pnpm/@prisma+client*/node_modules/.prisma/client/**'],
  },
  // Browsers and crawlers ask for /favicon.ico directly; the site icon is app/icon.png.
  async redirects() {
    return [{ source: '/favicon.ico', destination: '/icon.png', permanent: true }];
  },
  // App Links (Android) and Universal Links (iOS) for the Superstar mobile app: served from /api/well-known.
  async rewrites() {
    return [
      { source: '/.well-known/assetlinks.json', destination: '/api/well-known/assetlinks' },
      { source: '/.well-known/apple-app-site-association', destination: '/api/well-known/apple-app-site-association' },
      // The iPhone app keeps only addresses beginning with /app inside itself (see lib/iphone-app.ts).
      { source: '/app-ios/:path*', destination: '/:path*' },
    ];
  },
  async headers() {
    return [{
      // Brand images (app icons) may be fetched by other sites, e.g. developer consoles that take the app icon.
      source: '/brand/:path*',
      headers: [{ key: 'Access-Control-Allow-Origin', value: '*' }, { key: 'Cache-Control', value: 'public, max-age=86400' }],
    }, {
      source: '/guide/:image(.+\\.webp)',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }],
    }, {
      source: '/app/:workspace/channels/meta',
      headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }, { key: 'Cache-Control', value: 'private, no-store' }],
    }, {
      source: '/review/:path*',
      headers: reviewHeaders,
    }, {
      source: '/app-ios/review/:path*',
      headers: reviewHeaders,
    }];
  },
};

export default config;
