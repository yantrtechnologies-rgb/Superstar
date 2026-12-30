import Link from 'next/link';
import { company } from '../../company';
import { EnglishOnly } from '../../english-only';
import { PublicFooter } from '../../public-footer';

export const metadata = {
  title: 'Data Deletion',
  description: 'How to disconnect social channels and delete your Superstar account and data.',
};

export default function DataDeletion() {
  return (
    <main className="legal-page">
      <nav className="public-nav" aria-label="Legal navigation">
        <Link href="/" className="wordmark">Superstar</Link>
        <div><Link href="/legal/privacy">Privacy</Link><Link href="/legal/terms">Terms</Link></div>
      </nav>
      <article dir="ltr">
        <EnglishOnly />
        <p className="legal-kicker">Account and channel data</p>
        <h1>Data deletion instructions</h1>
        <p>You can remove a connected social account from Superstar at any time. Open <strong>Channels</strong> in your workspace, find the connection, and choose <strong>Disconnect</strong>. You can also revoke Superstar directly from the connected provider&apos;s apps and integrations settings.</p>

        <h2>Delete your account yourself</h2>
        <ol>
          <li>Sign in on the website or in the Superstar app and open <Link href="/app#delete-account">your list of workspaces</Link>.</li>
          <li>Scroll to <strong>Delete account</strong> at the bottom. It lists the workspaces that will be deleted with your account.</li>
          <li>Type your email address and choose <strong>Delete my account</strong>. It happens straight away and cannot be undone.</li>
        </ol>
        <p>If a workspace has a paid plan that still renews, cancel the plan first.</p>

        <h2>Ask us to do it</h2>
        <p>If you cannot sign in, we can delete the account for you:</p>
        <ol>
          <li>Email <a href="mailto:xolnettechnologies@gmail.com?subject=Superstar%20data%20deletion%20request">xolnettechnologies@gmail.com</a> from the email address used for your Superstar account.</li>
          <li>Use the subject “Superstar data deletion request” and identify the workspace to remove.</li>
          <li>We will verify ownership, confirm the scope of the request, and send a completion notice to the account email.</li>
        </ol>
        <p>Deletion removes active connection credentials, account information and workspace content associated with the verified request. Limited records may remain where required for security, fraud prevention, financial reporting or law, and encrypted backups expire on their normal retention cycle.</p>
        <p>Requests are handled by {company.legalName}, {company.address}, usually within 30 days.</p>
      </article>
      <PublicFooter />
    </main>
  );
}
