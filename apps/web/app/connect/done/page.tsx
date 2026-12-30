import { msg } from '../../../lib/i18n';
import { getT } from '../../../lib/i18n-server';

export async function generateMetadata() {
  const t = await getT();
  return { title: t('Connection'), robots: { index: false, follow: false }, referrer: 'no-referrer' as const };
}

// Results of a connection a client made through an agency's connect link. Shows no workspace data.
const results: Record<string, [string, string]> = {
  saved: [msg('You\'re connected'), msg('Your account is now connected. You can close this page; whoever sent you the link can start scheduling posts.')],
  'oauth-canceled': [msg('Nothing was connected'), msg('You canceled the sign-in. Open the link again whenever you are ready.')],
  'meta-canceled': [msg('Nothing was connected'), msg('You canceled the Facebook sign-in. Open the link again whenever you are ready.')],
  'meta-permissions': [msg('Some access was not granted'), msg('Open the link again and allow every permission Facebook asks for, otherwise posts cannot be published.')],
  'meta-empty': [msg('No Pages found'), msg('Facebook shared no Page you can publish to. Open the link again, choose "Edit access" on Facebook and tick your Pages. Personal profiles can\'t be connected. Instagram needs a professional account linked to a Facebook Page.')],
  'meta-unavailable': [msg('The connection did not complete'), msg('Facebook did not finish the connection. Open the link again and try once more.')],
  'linkedin-pages-not-approved': [msg('LinkedIn Pages are not available yet'), msg('LinkedIn is still reviewing company-page access for Superstar. Ask whoever sent the link for a LinkedIn profile link instead.')],
  'linkedin-no-pages': [msg('No LinkedIn Pages found'), msg('LinkedIn found no company page where you are an administrator.')],
  'linkedin-unavailable': [msg('The connection did not complete'), msg('LinkedIn did not finish the connection. Open the link again and try once more.')],
  'youtube-unavailable': [msg('The connection did not complete'), msg('Google did not finish the connection. Open the link again and try once more.')],
  'youtube-no-channel': [msg('No YouTube channel'), msg('That Google account has no YouTube channel. Create one at youtube.com, then open the link again.')],
  'instagram-unavailable': [msg('The connection did not complete'), msg('Instagram did not finish the connection. Allow both requested permissions, then open the link again.')],
  'instagram-not-professional': [msg('A Business or Creator account is needed'), msg('That Instagram account is personal. In the Instagram app, switch it to Business or Creator (it is free), then open the link again.')],
  'x-unavailable': [msg('The connection did not complete'), msg('X did not finish the connection. On X, tick "I trust this app" before authorizing, then open the link again.')],
  'plan-limit': [msg('Nothing was connected'), msg('The workspace you are connecting to has reached its channel limit. Let whoever sent you the link know.')],
  invalid: [msg('This link is no longer valid'), msg('The link expired, was revoked, or this attempt timed out. Ask whoever sent it to you for a new one, or open it again.')],
};

export default async function ConnectLinkDone({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const t = await getT();
  const { status = 'invalid' } = await searchParams;
  const [title, text] = results[Object.hasOwn(results, status) ? status : 'invalid']!;
  return (
    <main className="identity-shell">
      <p className="wordmark">Superstar</p>
      <h1>{t(title)}</h1>
      <p role="status">{t(text)}</p>
    </main>
  );
}
