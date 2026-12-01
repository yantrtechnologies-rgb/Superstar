import { appLoginChallenge } from '@cadencedesk/data';
import Link from 'next/link';
import { googleSignInConfig } from '../../../lib/auth-config';
import { googleSignInAction } from '../actions';
import { SubmitButton } from '../submit-button';
import { AutoSubmit } from './auto-submit';

export const dynamic = 'force-dynamic';

/**
 * Opened by the Superstar mobile app in the phone's browser: Google refuses to sign in inside an app, so the sign-in
 * runs here and the result is handed back to the app (see packages/data/src/app-login.ts).
 */
export default async function AppSignIn({ searchParams }: { searchParams: Promise<{ challenge?: string }> }) {
  const { challenge } = await searchParams;
  if (!challenge || !appLoginChallenge.test(challenge) || !googleSignInConfig()) {
    return (
      <main className="identity-shell">
        <p className="wordmark">Superstar</p>
        <h1>Open this from the Superstar app</h1>
        <p>Go back to the Superstar app and tap Sign in with Google again, or <Link href="/login">sign in here</Link>.</p>
      </main>
    );
  }
  return (
    <main className="identity-shell">
      <p className="wordmark">Superstar</p>
      <h1>Sign in with Google</h1>
      <p>Choose your Google account. You will return to the Superstar app when you are done.</p>
      <form action={googleSignInAction} className="identity-form google-sign-in" id="app-google-sign-in">
        <input type="hidden" name="intent" value="app" />
        <input type="hidden" name="challenge" value={challenge} />
        <SubmitButton className="google-button" pending="Opening Google…"><span>Continue with Google</span></SubmitButton>
      </form>
      <AutoSubmit formId="app-google-sign-in" />
    </main>
  );
}