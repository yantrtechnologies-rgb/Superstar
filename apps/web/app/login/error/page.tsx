import Link from 'next/link';

export default function LoginError() {
  return (
    <main className="identity-shell">
      <p className="wordmark">Superstar</p>
      <h1>Sign-in did not finish</h1>
      <p>Go back and try again. If you used an emailed link, request a fresh one and open it from your most recent Superstar email.</p>
      <Link href="/login">Back to sign in</Link>
    </main>
  );
}
