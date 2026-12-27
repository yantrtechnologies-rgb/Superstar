const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.href === 'https://accounts.google.com/.well-known/openid-configuration') {
    return Response.json({
      issuer: 'https://accounts.google.com',
      authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
      token_endpoint: 'https://oauth2.googleapis.com/token',
      userinfo_endpoint: 'https://openidconnect.googleapis.com/v1/userinfo',
      jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs',
      id_token_signing_alg_values_supported: ['RS256'],
      code_challenge_methods_supported: ['S256'],
    });
  }
  if (url.href === 'https://oauth2.googleapis.com/token') {
    // Sign in with Google: the test's code is "signin-" plus the email. Like Google, refuse any other return address.
    const body = new URLSearchParams(String(init?.body ?? ''));
    if (body.get('code')?.startsWith('signin-')) {
      if (!body.get('redirect_uri')?.endsWith('/login/google/return') || !body.get('code_verifier')) {
        return Response.json({ error: 'redirect_uri_mismatch' }, { status: 400 });
      }
      const email = body.get('code').slice('signin-'.length);
      const now = Math.floor(Date.now() / 1000);
      const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
      const claims = {
        iss: 'https://accounts.google.com', aud: 'playwright-youtube-id', sub: 'google-' + email, email, email_verified: true,
        name: 'Google Person', iat: now, exp: now + 3600,
      };
      return Response.json({
        access_token: 'fixture-google-access', token_type: 'Bearer', expires_in: 3600, scope: 'openid email profile',
        id_token: `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode(claims)}.${Buffer.from('fixture').toString('base64url')}`,
      });
    }
    return Response.json({ access_token: 'fixture-youtube-access', expires_in: 3600, refresh_token: 'fixture-youtube-refresh' });
  }
  if (url.origin === 'https://www.googleapis.com' && url.pathname === '/youtube/v3/channels') {
    return Response.json({ items: [{ id: 'UC_fixture_channel', snippet: { title: 'Fixture YouTube' } }] });
  }
  if (url.origin === 'https://api.x.com' && url.pathname === '/2/oauth2/token') {
    return Response.json({ access_token: 'fixture-x-access', refresh_token: 'fixture-x-refresh', expires_in: 7200 });
  }
  if (url.origin === 'https://api.x.com' && url.pathname === '/2/users/me') {
    return Response.json({ data: { id: '123456789012345678', name: 'Fixture X', username: 'fixture_x' } });
  }
  return originalFetch(input, init);
};
