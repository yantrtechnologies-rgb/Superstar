import Link from 'next/link';

export function GuideNav() {
  return (
    <nav className="public-nav" aria-label="Guide navigation">
      <Link href="/" className="wordmark">Superstar</Link>
      <div><Link href="/guide">Topics</Link><Link href="/app" className="btn btn-outline btn-pill">Open Superstar</Link></div>
    </nav>
  );
}
