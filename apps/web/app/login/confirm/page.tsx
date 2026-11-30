import Link from 'next/link';

export const dynamic = 'force-dynamic';

/**
 * The email sign-in link lands here instead of on the one-time callback itself. Email security scanners (Gmail,
 * Outlook Safe Links, antivirus) open links to check them, which used up the one-time link before the person clicked
 * it. They load pages but do not submit forms, so the link is only used when the person presses the button.
 */
export default async function ConfirmSignIn({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const provider = typeof params.provider === 'string' && /^[a-z0-9-]{1,40}$/.test(params.provider) ? params.provider : null;
  const fields = Object.entries(params)
    .filter(([key, value]) => key !== 'provider' && typeof value === 'string' && value.length <= 2048)
    .slice(0, 10) as [string, string][];
  if (!provider || !fields.some(([key]) => key === 'token')) {
    return (
      <main className="identity-shell">
        <Link href="/" className="wordmark">Superstar</Link>
        <h1>This sign-in link is incomplete</h1>
        <p>Open the latest sign-in email again, or <Link href="/login">request a new link</Link>.</p>
      </main>
    );
  }
  return (
    <main className="identity-shell">
      <Link href="/" className="wordmark">Superstar</Link>
      <h1>Confirm sign-in</h1>
      <p>Press the button to finish signing in to Superstar.</p>
      <form method="get" action={`/api/auth/callback/${provider}`} className="identity-form">
        {fields.map(([key, value]) => <input key={key} type="hidden" name={key} value={value} />)}
        <button type="submit" className="primary">Sign in to Superstar</button>
      </form>
    </main>
  );
}
