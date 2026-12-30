import { metaConnectionAction } from './meta/actions';
import { discordInstallConfigured, listDiscordChannelChoices, metaConfiguration, canManageTeam, connectLinkProviderName, connectLinkProviders, getProvider, linkedInPagesConfigured, listChannels, listConnectLinks, providerIds, providers, reminderNetwork, reminderNetworks, reminderRecipients } from '@cadencedesk/data';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMembership, requireUser } from '../../../../lib/require-user';
import { connectChannelAction, disconnectOAuthAction, startOAuthAction } from '../publishing-actions';
import { connectLinkAction } from './connect-link-actions';
import { CopyLink } from './copy-link';
import { reminderChannelAction } from './reminder-actions';
import { msg } from '../../../../lib/i18n';
import { getT } from '../../../../lib/i18n-server';

const messages: Record<string, string> = {
  saved: msg('Channel connected.'),
  'plan-limit': msg('The channel limit on your plan is reached, so nothing new was connected. Upgrade on the Billing page, or disconnect a channel first.'),
  'linkedin-pages-not-approved': msg('LinkedIn hasn\'t approved company-page access for Superstar yet (LinkedIn is reviewing it). You can connect your personal LinkedIn profile meanwhile; page connection will work as soon as LinkedIn approves.'),
  'linkedin-no-pages': msg('LinkedIn found no company pages where you are an administrator. Ask a page admin to add you as an admin, then connect again.'),
  'oauth-canceled': msg('Connection canceled, so nothing was connected. You can try again whenever you are ready.'),
  'meta-canceled': msg('Authorization canceled. You can try again when ready.'),
  'meta-permissions': msg('Grant the requested Page and Instagram permissions, then reconnect.'),
  'meta-empty': msg('No eligible accounts were found. Use a Facebook Page you manage (personal profiles can\'t be connected), and in the Facebook window choose "Edit access" and tick your Pages. Instagram requires a professional account linked to that Page.'),
  'meta-unavailable': msg('The connection could not be completed. Start again and check the app configuration and granted permissions.'),
  'meta-disconnected': msg('Account disconnected from this workspace.'),
  disconnected: msg('LinkedIn disconnected. Its publishing history is still available.'),
  invalid: msg('Enter a destination ID in the format shown for that provider.'),
  unavailable: msg('You do not have access to manage this connection.'),
  provider: msg('Check the workspace destination grant, bot configuration and provider access.'),
  'linkedin-unavailable': msg('LinkedIn authorization was unsuccessful. Check the app configuration and try again.'),
  'youtube-unavailable': msg('YouTube authorization was unsuccessful. Check Google OAuth configuration and try again.'),
  'youtube-no-channel': msg('That Google account has no YouTube channel. Create a channel at youtube.com, then connect again.'),
  'slack-unavailable': msg('Slack did not finish connecting, so nothing was added. Try again and pick a channel on Slack\'s screen.'),
  'pinterest-unavailable': msg('Pinterest sign-in was unsuccessful, so nothing was connected. Try again and allow access.'),
  'pinterest-no-boards': msg('That Pinterest account has no boards yet. Create a board on Pinterest, then connect again.'),
  'reddit-unavailable': msg('Reddit sign-in was unsuccessful, so nothing was connected. Try again and click Allow.'),
  'google-business-unavailable': msg('Google Business Profile sign-in was unsuccessful. Use the Google account that manages your business, and allow access.'),
  'google-business-none': msg('That Google account manages no business locations. Use the account that owns or manages your Business Profile.'),
  'plan-partial': msg('Some accounts were connected, but your plan has no room for all of them. Upgrade on the Billing page to add the rest.'),
  'x-unavailable': msg('X authorization was unsuccessful. Check the X app configuration and try again.'),
  'link-created': msg('Connect link created. Copy it below and send it to your client.'),
  'link-revoked': msg('Connect link revoked. It no longer works.'),
  'link-unavailable': msg('That connect link could not be created or changed. Check the network is configured, then try again.'),
  'instagram-unavailable': msg('Instagram sign-in was unsuccessful, so nothing was connected. Grant both requested permissions and try again.'),
  'instagram-not-professional': msg('That Instagram account is a personal account. Switch it to Business or Creator in the Instagram app (Settings → Account type and tools), then connect again.'),
  'discord-installed': msg('Superstar bot added to your Discord server. Now choose the channel to post in below.'),
  'discord-canceled': msg('Discord was canceled, so the bot was not added. You can try again whenever you are ready.'),
  'discord-unavailable': msg('Discord did not confirm the server, so nothing was added. Try again, and pick a server where you are the owner or have Manage Server.'),
  'reminder-added': msg('Reminder channel added, and a reminder setup email has been sent to the recipient. Choose the channel when you schedule a post, and Superstar emails the post kit when it is due.'),
  'reminder-added-no-email': msg('Reminder channel added, but the setup email to the recipient could not be sent. Reminders will still be emailed when posts are due.'),
  'reminder-removed': msg('Reminder channel removed. Posts already sent stay on the Reminders page.'),
  'reminder-invalid': msg('Give the reminder channel a name and choose who gets the email.'),
};

// How each network decides which account gets connected, so testers never connect someone else's account by accident.
const facebookSignOut = { signOut: 'https://www.facebook.com/logout.php', site: 'Facebook' };
const accountNotes: Record<string, { text: string; signOut?: string; site?: string }> = {
  facebook: { text: msg('Facebook connects the profile already signed in to Facebook on this browser, and asks only for the password of that profile, even if you signed in to Superstar as someone else. To use a different profile, log out of Facebook in this browser first (link below), then connect and sign in with the profile you want. When Facebook lists your Pages, tick every Page you want (choose "Edit access" if it skips that step); you can connect several Pages at once. Personal profiles can\'t be connected: Facebook only lets apps post to Pages. For a profile or Group, add a reminder channel below instead. If Facebook says "Feature Unavailable", the Superstar owner needs to add you as a tester; come back here with your browser\'s Back button.'), ...facebookSignOut },
  instagram: { text: msg('Facebook connects the profile already signed in to Facebook on this browser, and asks only for the password of that profile, even if you signed in to Superstar as someone else. To use a different profile, log out of Facebook in this browser first (link below), then connect and sign in with the profile you want. If Facebook says "Feature Unavailable", the Superstar owner needs to add you as a tester; come back here with your browser\'s Back button.'), ...facebookSignOut },
  'instagram-direct': { text: msg('Instagram always asks you to log in, so you can pick the right account. It must be a Business or Creator account (free to switch in the Instagram app); no Facebook Page is needed.') },
  youtube: { text: msg('Google shows its account chooser. Pick your own account, or "Use another account".') },
  slack: { text: msg('Slack asks which channel Superstar may post to. Each connection is one channel; connect again to add more. For a private channel, invite the Superstar app to it first.') },
  linkedin: { text: msg('LinkedIn always connects the account already signed in on this browser and cannot be asked to switch. If that is not you, sign out of LinkedIn first.'), signOut: 'https://www.linkedin.com/m/logout/' },
  x: { text: msg('On X\'s page, tick "I trust this app" first: the Authorize app button stays greyed out until you do. X connects the account already signed in on this browser. If that is not you, sign out of X first.'), signOut: 'https://x.com/logout' },
};

async function AccountNote({ provider }: { provider: string }) {
  const t = await getT();
  const note = accountNotes[provider];
  if (!note) return null;
  return (
    <p className="account-note">
      {t(note.text)}
      {note.signOut && <> {t('<a>Sign out of {site}</a>, then come back and connect.', { a: (text) => <a href={note.signOut} target="_blank" rel="noreferrer">{text}</a>, site: note.site ?? (provider === 'x' ? 'X' : 'LinkedIn') })}</>}
    </p>
  );
}

export default async function Channels({ params, searchParams }: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<{ status?: string; reason?: string }>;
}) {
  const t = await getT();
  const user = await requireUser();
  const [{ workspace }, { status, reason: rawReason }] = await Promise.all([params, searchParams]);
  const reason = typeof rawReason === 'string' ? rawReason.slice(0, 200) : '';
  const membership = await getMembership(user.id, workspace);
  if (!membership) notFound();
  const channels = await listChannels(user.id, workspace);
  const canManage = canManageTeam(membership.role);
  const linkProviders = canManage ? connectLinkProviders() : [];
  const links = canManage ? await listConnectLinks(user.id, workspace) : [];
  const recipients = canManage ? await reminderRecipients(user.id, workspace) : [];
  const discordChoices = canManage ? await listDiscordChannelChoices(user.id, workspace) : { servers: 0, channels: [] };
  const marks: Record<string, string> = { facebook: 'f', instagram: 'ig', linkedin: 'in', youtube: '▶', x: 'X', telegram: 'tg', discord: 'dc', slack: 'sl', pinterest: 'P', reddit: 'r/', 'google-business': 'G', reminder: '⏰', 'instagram-direct': 'ig' };
  return (
    <>
      <header className="page-header">
        <div>
          <h1>{t('Channels')}</h1>
          <p>{t('Connected accounts you can publish to from this workspace.')}</p>
        </div>
        <Link className="btn" href={`/app/${workspace}/channels/organization`}>{t('Channel groups and posting slots')}</Link>
      </header>
      {status && Object.hasOwn(messages, status) && <p role="status">{t(messages[status]!)}{reason && ['provider', 'unavailable'].includes(status) ? ` ${t(reason)}` : ''}</p>}
      {channels.length ? (<ul className="channel-grid">
          {channels.map((channel) => {
            const provider = getProvider(channel.provider);
            const credential = channel.credential;
            const meta = channel.provider === 'facebook' || channel.provider === 'instagram';
            const oauth = provider?.kind === 'oauth' || meta;
            const health = !credential || credential.revokedAt ? [t('Reconnect required'), 'badge-bad']
              : credential.accessExpiresAt.getTime() <= Date.now() ? [t('Access token expired'), 'badge-warn'] : [t('Authorized'), 'badge-ok'];
            return (
              <li key={channel.id} className="channel-card">
                <header>
                  <span className="channel-avatar" data-provider={channel.provider} aria-hidden="true">
                    {channel.name.slice(0, 1)}<small>{marks[channel.provider] ?? ''}</small>
                  </span>
                  <div>
                    <strong>{channel.name}</strong>
                    <span>{channel.provider === 'reminder' ? t('{name} · reminder', { name: t(reminderNetwork(channel.externalId).name) })
                      : provider?.name ?? (channel.provider === 'facebook' ? t('Facebook Page') : channel.provider === 'instagram' ? 'Instagram' : channel.provider)}</span>
                  </div>
                </header>
                {channel.provider === 'reminder' ? (<>
                    {channel.reminderEmail
                      ? <span className="badge badge-ok">{t('Emails {reminderEmail}', { reminderEmail: channel.reminderEmail })}</span>
                      : <span className="badge badge-muted">{t('Reminders off')}</span>}
                    {canManage && channel.reminderEmail && (<form action={reminderChannelAction}>
                        <input type="hidden" name="intent" value="remove" />
                        <input type="hidden" name="workspace" value={workspace} />
                        <input type="hidden" name="channelId" value={channel.id} />
                        <button type="submit" className="btn">{t('Remove {name}', { name: channel.name })}</button>
                      </form>)}
                  </>) : oauth ? <span className={'badge ' + health[1]}>{health[0]}</span> : <span className="badge badge-ok">{t('Bot connected')}</span>}
                {meta && <p>{t('Ready for draft selection and scheduled publishing.')}</p>}
                {meta && canManage && credential && (<form action={metaConnectionAction}>
                    <input type="hidden" name="intent" value="disconnect" />
                    <input type="hidden" name="workspace" value={workspace} />
                    <input type="hidden" name="channelId" value={channel.id} />
                    <button type="submit" className="btn">{t('Disconnect {name}', { name: channel.name })}</button>
                  </form>)}
                {(['linkedin', 'youtube', 'x', 'instagram-direct', 'slack', 'pinterest', 'reddit', 'google-business'].includes(channel.provider)) && canManage && credential && (<form action={disconnectOAuthAction}>
                    <input type="hidden" name="workspace" value={workspace} />
                    <input type="hidden" name="channelId" value={channel.id} />
                    <input type="hidden" name="provider" value={channel.provider} />
                    <button type="submit" className="btn">{t('Disconnect {name}', { name: channel.name })}</button>
                  </form>)}
              </li>
            );
          })}
        </ul>) : <section className="panel"><p>{t('No channels are connected yet. Pick a network below to add your first one.')}</p></section>}
      {canManage && <>
        <h2>{t('Add a channel')}</h2>
        <p className="connect-hint">
          {t('Each network opens its own sign-in, so you connect <strong>your</strong> account. Superstar never uses anyone else\'s connection. If a network shows someone else\'s name, follow the note on its card, or use a private window.', { strong: (text) => <strong>{text}</strong> })}
        </p>
        <div className="provider-grid">
          {(['facebook', 'instagram'] as const).map((provider) => (
            <section key={provider} className="provider-card">
              <h3><span className="channel-avatar" data-provider={provider} aria-hidden="true">{marks[provider]}</span>{provider === 'facebook' ? t('Connect Facebook Pages') : t('Connect Instagram')}</h3>
              <p>{provider === 'facebook'
                ? t('Sign in with Facebook and choose the Pages you manage.')
                : t('Sign in with Facebook to select professional Instagram accounts linked to your Pages.')}</p>
              <AccountNote provider={provider} />
              {metaConfiguration() ? (<form action={metaConnectionAction}>
                  <input type="hidden" name="intent" value="connect" />
                  <input type="hidden" name="workspace" value={workspace} />
                  <input type="hidden" name="provider" value={provider} />
                  <button type="submit" className="primary">{provider === 'facebook' ? t('Continue with Facebook for Pages') : t('Continue with Facebook for Instagram')}</button>
                </form>) : (<details>
                  <summary>{t('Connection setup required')}</summary>
                  <p className="muted-line">{t('Ask your operator to configure the Meta app ID, app secret, API version and token encryption key, and register the /api/connect/meta callback for this site\'s address.')}</p>
                  <a href="https://developers.facebook.com/apps/" target="_blank" rel="noreferrer">{t('Open Meta app dashboard')}</a>
                </details>)}
            </section>
          ))}
          {providerIds.filter((id) => !['facebook', 'instagram', 'reminder'].includes(id)).map((id) => {
            const provider = providers[id];
            if (provider.kind === 'reminder') return null;
            const configured = provider.kind === 'oauth' ? provider.configured()
              : Boolean(process.env[provider.tokenEnv] && process.env[provider.grantsEnv]);
            // Instagram Login needs its own Instagram app credentials, which Meta no longer issues to newer apps; hide it until set up.
            // Networks whose developer app is not set up yet stay hidden.
            if (['instagram-direct', 'pinterest', 'reddit', 'google-business'].includes(id) && !configured) return null;
            if (id === 'discord' && (discordInstallConfigured() || process.env.DISCORD_BOT_TOKEN)) {
              return (
                <section key={id} id="discord" className="provider-card">
                  <h3><span className="channel-avatar" data-provider={id} aria-hidden="true">{marks[id]}</span>{t('Connect Discord')}</h3>
                  <p>
                    {t('1. Add the Superstar bot to your Discord server (you need to be its owner or have Manage Server). 2. Choose the text channel Superstar should post in.')}
                  </p>
                  {discordInstallConfigured() && (<form action={startOAuthAction}>
                      <input type="hidden" name="workspace" value={workspace} />
                      <input type="hidden" name="provider" value="discord" />
                      <button type="submit" className={discordChoices.servers ? 'btn' : 'primary'}>
                        {discordChoices.servers ? t('Add Superstar to another Discord server') : t('Add Superstar to your Discord server')}
                      </button>
                    </form>)}
                  {discordChoices.channels.length > 0 && (<form action={connectChannelAction} className="identity-form">
                      <input type="hidden" name="workspace" value={workspace} />
                      <input type="hidden" name="provider" value="discord" />
                      <label htmlFor="channel-discord-pick">{t('Channel to post in')}</label>
                      <select id="channel-discord-pick" name="channel" required>
                        {discordChoices.channels.map((channel) => (
                          <option key={channel.id} value={channel.id}>#{channel.name} · {channel.server}</option>
                        ))}
                      </select>
                      <button type="submit" className="primary">{t('Connect channel')}</button>
                    </form>)}
                  {discordChoices.servers > 0 && discordChoices.channels.length === 0 && (<p className="muted-line">{t('Every text channel the bot can see is already connected. To add a private channel, give the Superstar bot access to it in Discord, then reload this page.')}</p>)}
                  <details>
                    <summary>{t('Enter a channel ID instead')}</summary>
                    <form action={connectChannelAction} className="identity-form">
                      <input type="hidden" name="workspace" value={workspace} />
                      <input type="hidden" name="provider" value="discord" />
                      <label htmlFor="channel-discord">{t('Server text channel ID')}</label>
                      <input id="channel-discord" name="channel" maxLength={60} required placeholder="e.g. 1576992040107905190" />
                      <button type="submit" className="btn">{t('Connect or refresh')}</button>
                    </form>
                  </details>
                </section>
              );
            }
            return (
              <section key={id} className="provider-card">
                <h3><span className="channel-avatar" data-provider={id} aria-hidden="true">{marks[id] ?? provider.name.slice(0, 1)}</span>{t('Connect {name}', { name: t(provider.name) })}</h3>
                <p>{t(provider.connectionHelp)}</p>
                {provider.kind === 'oauth' && <AccountNote provider={id} />}
                {!configured ? <span className="badge badge-muted">{t('Operator configuration required')}</span> : provider.kind === 'bot' ? (<form action={connectChannelAction} className="identity-form">
                    <input type="hidden" name="workspace" value={workspace} />
                    <input type="hidden" name="provider" value={id} />
                    <label htmlFor={`channel-${id}`}>{t(provider.destinationLabel)}</label>
                    <input id={`channel-${id}`} name="channel" maxLength={40} required />
                    <button type="submit" className="primary">{t('Connect or refresh {name}', { name: t(provider.name) })}</button>
                  </form>) : (<form action={startOAuthAction}>
                    <input type="hidden" name="workspace" value={workspace} />
                    <input type="hidden" name="provider" value={id} />
                    <button type="submit" className="primary">{t('Authorize or reconnect {name}', { name: t(provider.name) })}</button>
                  </form>)}
              </section>
            );
          })}
          {linkedInPagesConfigured() && (<section className="provider-card">
              <h3><span className="channel-avatar" data-provider="linkedin" aria-hidden="true">{marks.linkedin}</span>{t('Connect LinkedIn Page')}</h3>
              <p>{t('Post as your company page instead of your personal profile. Sign in with a LinkedIn account that is an admin of the page; every page you administer is added as a channel.')}</p>
              <p className="account-note">{t('LinkedIn must approve Superstar for company pages. If it hasn\'t yet, you\'ll see a message here after signing in, and nothing is connected.')}</p>
              <form action={startOAuthAction}>
                <input type="hidden" name="workspace" value={workspace} />
                <input type="hidden" name="provider" value="linkedin-pages" />
                <button type="submit" className="primary">{t('Connect LinkedIn Page')}</button>
              </form>
            </section>)}
          <section id="reminder-channel" className="provider-card">
            <h3><span className="channel-avatar" data-provider="reminder" aria-hidden="true">⏰</span>{t('Facebook profile, Group or other (reminder)')}</h3>
            <p>
              {t('Facebook doesn\'t let any app post to personal profiles or Groups. Add one here, and when a post is due Superstar emails the text and media to the person you choose. They post it themselves in a minute, then mark it done on the Reminders page.')}
            </p>
            <form action={reminderChannelAction} className="identity-form">
              <input type="hidden" name="intent" value="add" />
              <input type="hidden" name="workspace" value={workspace} />
              <label htmlFor="reminder-network">{t('Where it gets posted')}</label>
              <select id="reminder-network" name="network" defaultValue="facebook-profile">
                {Object.entries(reminderNetworks).map(([id, network]) => <option key={id} value={id}>{t(network.name)}</option>)}
              </select>
              <label htmlFor="reminder-name">{t('Name')}</label>
              <input id="reminder-name" name="name" maxLength={80} required placeholder={t('e.g. Reshma Patel\'s profile')} />
              <label htmlFor="reminder-recipient">{t('Email the reminder to')}</label>
              <select id="reminder-recipient" name="recipientId" required>
                {recipients.map((member) => <option key={member.id} value={member.id}>{member.name ? `${member.name} (${member.email})` : member.email}</option>)}
              </select>
              <p className="muted-line">{t('Only workspace members can get reminders. To remind a client, invite them on Team settings first.')}</p>
              <button type="submit" className="primary">{t('Add reminder channel')}</button>
            </form>
          </section>
        </div>
        {linkProviders.length > 0 && (<section id="client-links" className="panel">
            <h2>{t('Client connect links')}</h2>
            <p>
              {t('Let a client connect their own account without sharing a password or creating a Superstar account. Create a link, send it to them, and they sign in on the network themselves; the account then appears in this workspace. Links work for 7 days and can be used several times until you revoke them.')}
            </p>
            <form action={connectLinkAction} className="identity-form">
              <input type="hidden" name="intent" value="create" />
              <input type="hidden" name="workspace" value={workspace} />
              <label htmlFor="link-provider">{t('Network')}</label>
              <select id="link-provider" name="provider" required defaultValue={linkProviders[0]}>
                {linkProviders.map((id) => <option key={id} value={id}>{t(connectLinkProviderName(id))}</option>)}
              </select>
              <label htmlFor="link-label">{t('Client name (optional, shown to the client)')}</label>
              <input id="link-label" name="label" maxLength={80} placeholder={t('e.g. Sharma Dental Clinic')} />
              <button type="submit" className="primary">{t('Create connect link')}</button>
            </form>
            {links.length > 0 && (<ul className="connect-links">
                {links.map((link) => (
                  <li key={link.id}>
                    <p>
                      <strong>{t(link.providerName)}</strong>{link.label ? ` · ${link.label}` : ''}
                      <small> {link.lastUsedAt
                        ? t('— by {createdBy}, expires {date}, last opened {opened} UTC', { createdBy: link.createdBy, date: link.expiresAt.toUTCString().slice(0, 16), opened: link.lastUsedAt.toUTCString().slice(0, 22) })
                        : t('— by {createdBy}, expires {date}, not opened yet', { createdBy: link.createdBy, date: link.expiresAt.toUTCString().slice(0, 16) })}</small>
                    </p>
                    <CopyLink url={link.url} label={t('Connect link for {providerName}', { providerName: t(link.providerName) + (link.label ? ' · ' + link.label : '') })} />
                    <form action={connectLinkAction}>
                      <input type="hidden" name="intent" value="revoke" />
                      <input type="hidden" name="workspace" value={workspace} />
                      <input type="hidden" name="link" value={link.id} />
                      <button type="submit" className="btn">{t('Revoke')}</button>
                    </form>
                  </li>
                ))}
              </ul>)}
          </section>)}
      </>}
    </>
  );
}
