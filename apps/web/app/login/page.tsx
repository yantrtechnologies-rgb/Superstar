import Link from 'next/link';
import { googleSignInConfig, passwordSignInConfigured, signInConfigured } from '../../lib/auth-config';
import { LanguagePicker } from '../language-picker';
import { GoogleButton } from './google-button';
import { databaseState } from '../../lib/db-wake';
import { loginAction, passwordLoginAction } from './actions';
import { DatabaseWaking } from './database-waking';
import { SubmitButton } from './submit-button';
import { msg } from '../../lib/i18n';
import { getT } from '../../lib/i18n-server';

export const dynamic = 'force-dynamic';

const errors: Record<string, string> = {
  invalid: msg('That email and password did not match. Check them and try again.'),
  locked: msg('Too many attempts. Wait 15 minutes, or use an email sign-in link below.'),
  unavailable: msg('Password sign-in is not configured on this server.'),
  unverified: msg('Confirm your email address first. Sign in with your password to get a new confirmation link, or use an email sign-in link below.'),
};

export default async function Login({ searchParams }: { searchParams: Promise<{ intent?: string; error?: string; status?: string }> }) {
  const t = await getT();
  const { intent, error, status } = await searchParams;
  const passwords = passwordSignInConfigured();
  const links = signInConfigured();
  const database = await databaseState();
  if (!database.ready) {
    return (
      <main className="identity-shell">
        <Link href="/" className="wordmark">Superstar</Link>
        <h1>{t('Sign in')}</h1>
        <DatabaseWaking state={database} />
      </main>
    );
  }
  return (
    <main className="identity-shell">
      <Link href="/" className="wordmark">Superstar</Link>
      <h1>{t('Sign in')}</h1>
      {error && Object.hasOwn(errors, error) && <p role="status" className="status-error">{t(errors[error]!)}</p>}
      {status === 'account-deleted' && <p role="status">{t('Your account was deleted.')}</p>}
      {googleSignInConfig() && <GoogleButton intent={intent} label={t('Sign in with Google')} />}
      {passwords && (<form action={passwordLoginAction} className="identity-form">
          {intent === 'channels' && <input type="hidden" name="intent" value="channels" />}
          <label htmlFor="password-email">{t('Email address')}</label>
          <input id="password-email" type="email" name="email" autoComplete="username" maxLength={254} required />
          <label htmlFor="password">{t('Password')}</label>
          <input id="password" type="password" name="password" autoComplete="current-password" maxLength={200} required />
          <SubmitButton className="primary" pending={t('Signing in…')}>{t('Sign in')}</SubmitButton>
          <p>{t('New here?')} <Link href={intent === 'channels' ? '/signup?intent=channels' : '/signup'}>{t('Create an account')}</Link></p>
        </form>)}
      {links ? (<form action={loginAction} className="identity-form">
          <h2>{passwords ? t('Or get a one-time sign-in link') : t('Get a sign-in link')}</h2>
          <p>{t('Enter your work email to receive a one-time sign-in link.')}</p>
          {googleSignInConfig() && <p className="iphone-only">{t('Joined with Google? Enter your Google email address here.')}</p>}
          {intent === 'channels' && <input type="hidden" name="intent" value="channels" />}
          <label htmlFor="email">{t('Email address')}</label>
          <input id="email" type="email" name="email" autoComplete="email" maxLength={254} required />
          <SubmitButton className={passwords ? '' : 'primary'} pending={t('Sending link…')}>{t('Send sign-in link')}</SubmitButton>
        </form>) : !passwords && <p>{t('Ask your workspace operator to configure sign-in.')}</p>}
      <LanguagePicker id="login-language" />
    </main>
  );
}
