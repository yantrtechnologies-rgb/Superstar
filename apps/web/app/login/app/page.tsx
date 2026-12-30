import { appLoginChallenge } from '@cadencedesk/data';
import Link from 'next/link';
import { googleSignInConfig } from '../../../lib/auth-config';
import { googleSignInAction } from '../actions';
import { SubmitButton } from '../submit-button';
import { AutoSubmit } from './auto-submit';
import { getT } from '../../../lib/i18n-server';

export const dynamic = 'force-dynamic';

/**
 * Opened by the Superstar mobile app in the phone's browser: Google refuses to sign in inside an app, so the sign-in
 * runs here and the result is handed back to the app (see packages/data/src/app-login.ts).
 */
export default async function AppSignIn({ searchParams }: { searchParams: Promise<{ challenge?: string }> }) {
  const t = await getT();
  const { challenge } = await searchParams;
  if (!challenge || !appLoginChallenge.test(challenge) || !googleSignInConfig()) {
    return (
      <main className="identity-shell">
        <p className="wordmark">Superstar</p>
        <h1>{t('Open this from the Superstar app')}</h1>
        <p>{t('Go back to the Superstar app and tap Sign in with Google again, or <a>sign in here</a>.', { a: (text) => <Link href="/login">{text}</Link> })}</p>
      </main>
    );
  }
  return (
    <main className="identity-shell">
      <p className="wordmark">Superstar</p>
      <h1>{t('Sign in with Google')}</h1>
      <p>{t('Choose your Google account. You will return to the Superstar app when you are done.')}</p>
      <form action={googleSignInAction} className="identity-form google-sign-in" id="app-google-sign-in">
        <input type="hidden" name="intent" value="app" />
        <input type="hidden" name="challenge" value={challenge} />
        <SubmitButton className="google-button" pending={t('Opening Google…')}><span>{t('Continue with Google')}</span></SubmitButton>
      </form>
      <AutoSubmit formId="app-google-sign-in" />
    </main>
  );
}