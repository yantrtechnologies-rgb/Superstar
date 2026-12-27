/**
 * Domain verification for the Superstar mobile app, so sign-in returns on superstar.xolnet.in open in the app:
 * - Android App Links: /.well-known/assetlinks.json lists the app's signing-certificate SHA-256 fingerprints
 *   (ANDROID_APP_CERT_SHA256, comma-separated: the Play App Signing key, plus the upload key for testing).
 * - iOS Universal Links: /.well-known/apple-app-site-association names the app by APPLE_TEAM_ID.
 */
const appId = 'in.xolnet.superstar';
// Never list the Google sign-in return (/login/google/return): it must finish in the browser that started it.
const paths = ['/api/connect/*', '/login/confirm', '/app', '/app/*', '/connect/*', '/review/*'];

function json(body: unknown) {
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' } });
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (file === 'assetlinks') {
    const fingerprints = (process.env.ANDROID_APP_CERT_SHA256 ?? '').split(',').map((value) => value.trim().toUpperCase())
      .filter((value) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(value));
    return json(fingerprints.length ? [{
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: appId, sha256_cert_fingerprints: fingerprints },
    }] : []);
  }
  if (file === 'apple-app-site-association') {
    const team = (process.env.APPLE_TEAM_ID ?? '').trim();
    return json({ applinks: { details: /^[A-Z0-9]{10}$/.test(team) ? [{ appIDs: [`${team}.${appId}`], components: paths.map((path) => ({ '/': path })) }] : [] } });
  }
  return new Response('Not found', { status: 404 });
}
