import Link from 'next/link';
import { company } from '../../company';
import { EnglishOnly } from '../../english-only';
import { PublicFooter } from '../../public-footer';

export const metadata = {
  title: 'Privacy Policy',
  description: 'How Superstar collects, uses and protects account and social-channel data.',
};

export default function PrivacyPolicy() {
  return (
    <main className="legal-page">
      <nav className="public-nav" aria-label="Legal navigation">
        <Link href="/" className="wordmark">Superstar</Link>
        <div><Link href="/legal/terms">Terms</Link><Link href="/legal/data-deletion">Delete data</Link></div>
      </nav>
      <article dir="ltr">
        <EnglishOnly />
        <p className="legal-kicker">Effective 23 December 2026</p>
        <h1>Privacy Policy</h1>
        <p>Superstar is a social media planning and publishing service operated by {company.legalName} (CIN {company.cin}), {company.address} (&ldquo;we&rdquo;, &ldquo;us&rdquo;). We are responsible for the personal data processed through Superstar. This policy explains what information the service processes, why it is used, and the choices available to you.</p>

        <h2>Information we process</h2>
        <ul>
          <li>Account information, including your email address, workspace membership and authentication records.</li>
          <li>Social-channel information you authorize a provider to share, such as profile or Page identifiers, names, access permissions and connection status.</li>
          <li>Content you create or upload, including drafts, media, schedules, approvals, comments and publishing results.</li>
          <li>Operational information such as audit events, error records, browser and device information, and security logs.</li>
          <li>Subscription and usage records. Payment card details are processed by the payment provider and are not stored by Superstar.</li>
        </ul>

        <h2>Meta, LinkedIn and other connected channels</h2>
        <p>When you connect a channel, Superstar uses the provider authorization you grant to discover destinations you administer and to perform actions you request, such as scheduling, publishing and retrieving supported analytics. Superstar does not publish without an action or schedule created by an authorized workspace member.</p>
        <p>Connection tokens are kept server-side and encrypted at rest. We request only the permissions needed for enabled features. You can disconnect a channel from Superstar or revoke access directly in the provider&apos;s account settings.</p>

        <h2>How information is used</h2>
        <p>We use information to provide and secure the service, publish requested content, maintain schedules and approvals, troubleshoot failures, prevent abuse, support users, and meet legal obligations. We do not sell personal information.</p>

        <h2>Google and YouTube data</h2>
        <p>Superstar&apos;s use and transfer of information received from Google APIs (YouTube and Sign in with Google) adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements. We use this information only to let you sign in, to show the YouTube channel you connected, to upload the videos you post or schedule to it, and to show you the comments on those videos so that you can reply. We do not use it for advertising, do not sell it, do not use it to train AI models, and do not let people read it except with your consent, for security, or where the law requires.</p>
        <p>YouTube is available only inside the Superstar website and app. Superstar&apos;s REST API, SDK, CLI, MCP server and webhooks do not include YouTube: they, and any outside AI agent or connector using them, cannot read YouTube data or upload, post or reply on YouTube. Each YouTube post must be approved by a person before it is published, and comment replies are sent only when a workspace member writes and sends them. If you set a post to repeat, its later repeats use the approval given to the original post.</p>

        <h2>Sharing and service providers</h2>
        <p>Information is shared only with connected social platforms when fulfilling your request, with service providers acting on our behalf, when required by law, or during a business transfer subject to appropriate safeguards. Our service providers are:</p>
        <ul>
          <li><strong>Amazon Web Services</strong>: hosting, database and file storage. Superstar&apos;s data is stored in the AWS Asia Pacific (Sydney) region, Australia.</li>
          <li><strong>Razorpay</strong>: subscription and credit payments. Card and bank details go directly to Razorpay.</li>
          <li><strong>Amazon Web Services (Amazon SES)</strong>: sending sign-in links, invitations and reminder emails.</li>
          <li><strong>Meta (WhatsApp Business Platform)</strong>: sending reminders to your WhatsApp number, only if you add the number and agree on your account page. You can remove it there at any time.</li>
          <li><strong>OpenAI and Google Gemini</strong>: only when you use AI Studio or AI features, to generate text, images or videos from the prompt and post content you provide. Data received from Meta, Google or other social platforms is not sent to these AI providers.</li>
        </ul>

        <h2>Retention and security</h2>
        <p>Workspace content is retained while the workspace is active and as needed for recovery, security and legal obligations. Connection credentials are removed when a channel is disconnected, subject to short-lived backups. We use access controls, tenant isolation, encryption and audit records to protect information, but no system can guarantee absolute security.</p>

        <h2>Your choices and deletion requests</h2>
        <p>You may disconnect channels, request access or correction, or request deletion of your Superstar account and associated personal data. Follow the <Link href="/legal/data-deletion">data deletion instructions</Link> or contact us. Some records may be retained where required for security, fraud prevention, billing or law.</p>

        <h2>Changes and contact</h2>
        <p>We may update this policy as the service changes. Material updates will be identified by a revised effective date. Questions or privacy requests can be sent to <a href={`mailto:${company.email}`}>{company.email}</a>, or by post to {company.legalName}, {company.address}. This policy is governed by the laws of India, including the Digital Personal Data Protection Act, 2023.</p>
      </article>
      <PublicFooter />
    </main>
  );
}
