/**
 * The user guide's text. Pictures live in public/guide/<image>.webp (sizes in images.json) and show a made-up workspace.
 * `steps` are numbered to match the numbers drawn on the section's picture. Text may use **bold** and [links](/path).
 */
export type GuideSection = {
  id: string;
  title: string;
  /** Where to click to get there, for example "Channels → Add a channel". */
  where?: string;
  intro?: string;
  image?: string;
  alt?: string;
  steps?: string[];
  points?: string[];
  note?: string;
  table?: { head: string[]; rows: string[][] };
  /** About buying: hidden inside the Android and iPhone apps, whose stores don't allow it. */
  purchase?: boolean;
};
export type GuideTopic = { slug: string; icon: string; title: string; summary: string; sections: GuideSection[]; purchase?: boolean };

export const guideTopics: GuideTopic[] = [
  {
    slug: 'getting-started', icon: '🚀', title: 'Getting started',
    summary: 'Create your account, sign in, make a workspace and find your way around.',
    sections: [
      {
        id: 'create-account', title: 'Create your account', where: 'Website or app → Create an account', image: 'signup',
        alt: 'The Create your account form with Google and email options',
        steps: [
          'The quickest way: press **Sign up with Google** and choose your Google account. You are signed in straight away.',
          'Or type your **email address** and choose a password of at least 10 characters. Type the same password again to confirm it.',
          'Press **Create account**. Superstar emails you a link. Open it within 15 minutes and press the button to confirm your address.',
        ],
        note: 'No email after a few minutes? Look in your spam or promotions folder, then ask for a new link on the sign-in page.',
      },
      {
        id: 'sign-in', title: 'Sign in', where: 'Sign in', image: 'login', alt: 'The Sign in page with three ways to sign in',
        steps: [
          '**Sign in with Google**, if you signed up with Google or your Google address is the same as your Superstar address.',
          'Your **email address and password**, then **Sign in**.',
          'A **one-time sign-in link**: type your email address, press **Send sign-in link**, open the email and press the button. No password needed.',
        ],
        points: [
          '**Forgot your password?** Use the one-time link to get in, then set a new password under **Your workspaces**.',
          'After too many wrong passwords, password sign-in pauses for 15 minutes. The one-time link still works.',
          'In the Android app, Google sign-in opens your phone’s browser and then brings you back to the app.',
          'The iPhone app has no Google button. If you joined with Google, ask for an email sign-in link with the same address.',
        ],
      },
      {
        id: 'workspaces', title: 'Create or join a workspace', where: 'Superstar logo → Your workspaces', image: 'workspaces',
        alt: 'Your workspaces page with an invitation and the form to create a workspace',
        intro: 'A workspace holds one team’s channels, posts, media and members. Make one for your business, or one for each brand you want to keep fully separate.',
        steps: [
          'Workspaces you belong to, with your role. Press one to open it.',
          'If someone invited you, press **Accept invitation**. Sign in with the email address the invitation was sent to.',
          'To make your own, type a **workspace name**, such as your business name.',
          'Type your **time zone**, such as Asia/Kolkata, Europe/London or America/New_York. The calendar and posting slots use it, so change it from UTC. You can [change it later](/guide/team#time-zone) too.',
          'Press **Create workspace**.',
        ],
      },
      {
        id: 'around', title: 'Find your way around', where: 'Overview', image: 'overview', alt: 'The workspace overview with the menu on the left',
        steps: [
          'The **menu**. **Publish** has your calendar, posts, media, channels and reminders. **Grow** has the inbox, analytics, AI Studio and automations. **Workspace** has tags, team settings and this guide. On a phone, the menu runs along the top: swipe it sideways.',
          '**Create post** is always at the top, on every page.',
          'Your **account menu**: all workspaces, team settings and sign out.',
        ],
        points: [
          'The four numbers show connected channels, upcoming posts, drafts and posts in review, and published posts.',
          '**Coming up next** lists the posts that will go out soonest.',
        ],
      },
      {
        id: 'first-post', title: 'Your first post in five steps',
        points: [
          '**1. Connect a channel.** Open **Channels** and connect, for example, your Facebook Page. See [Connect your channels](/guide/channels).',
          '**2. Press Create post** and choose the channel.',
          '**3. Write your text** and add a photo or video.',
          '**4. Check the preview** and any red messages under the text box.',
          '**5. Press Post now**, or pick a date and time and press **Schedule**. It then appears on the calendar.',
        ],
      },
      {
        id: 'password', title: 'Set or change your password', where: 'Superstar logo → Your workspaces → Set a password',
        points: [
          'Signed up with Google? You can add a password here too, so you have two ways to sign in.',
          'If you already have a password, type the current one first. New passwords need at least 10 characters.',
          'To leave, press **Sign out** at the bottom of the same page or in the account menu.',
        ],
      },
    ],
  },
  {
    slug: 'channels', icon: '🔗', title: 'Connect your channels',
    summary: 'Link Facebook, Instagram, YouTube, LinkedIn, X, Slack, Discord and Telegram, or let a client link theirs.',
    sections: [
      {
        id: 'your-channels', title: 'See and manage your channels', where: 'Channels', image: 'channels-list',
        alt: 'The Channels page with a card for each connected account',
        intro: 'A channel is one place you post to: a Page, a profile, a YouTube channel or a chat channel. Only the workspace owner and admins can connect or disconnect channels.',
        steps: [
          'Open [groups and posting slots](/guide/groups-and-slots) to sort channels by client and set regular posting times.',
          '**Disconnect** stops Superstar posting there. Posts already published stay online.',
        ],
        points: [
          '**Authorized** or **Bot connected**: ready to post.',
          '**Access token expired** or **Reconnect required**: the network ended the connection. Press the network’s connect button again and sign in. You keep the same channel and its scheduled posts.',
        ],
        note: 'Networks connect the account that is signed in on your browser. Check that it is the right account first, or use a private window.',
      },
      {
        id: 'facebook', title: 'Facebook Pages', where: 'Channels → Add a channel', image: 'channel-facebook', alt: 'The Connect Facebook Pages card',
        steps: ['Press **Continue with Facebook for Pages** and sign in with the profile that manages your Page.'],
        points: [
          'When Facebook lists your Pages, tick every Page you want. If it skips the list, choose **Edit access**.',
          'You can post text, up to 10 photos, a video, a Reel or a Story.',
          'Personal profiles and Groups can’t be connected, because Facebook doesn’t allow it. Use a [reminder](/guide/reminders) for those.',
        ],
      },
      {
        id: 'choose-pages', title: 'Choose which Pages to add', where: 'Shown after Facebook sign-in', image: 'channel-choose-pages',
        alt: 'The Choose your Facebook Pages screen',
        steps: ['Tick each Page you want in this workspace. A greyed-out Page shows why it can’t be added.', 'Press **Connect selected accounts**.'],
        note: 'A Page is missing? Press **Reconnect and choose Pages** lower down, choose **Edit access** in the Facebook window, and tick the Page.',
      },
      {
        id: 'instagram', title: 'Instagram', where: 'Channels → Add a channel', image: 'channel-instagram', alt: 'The Connect Instagram card',
        steps: ['Press **Continue with Facebook for Instagram**. Sign in to Facebook, tick your Page and its Instagram account, then choose the account in Superstar.'],
        points: [
          'Your Instagram account must be a **Business** or **Creator** account. Change it in the Instagram app under **Settings → Account type and tools**.',
          'It must also be linked to a Facebook Page you manage.',
          'Every Instagram post needs a photo or video. Videos are posted as Reels.',
        ],
      },
      {
        id: 'youtube', title: 'YouTube', where: 'Channels → Add a channel', image: 'channel-youtube', alt: 'The Connect YouTube channel card',
        steps: ['Press **Authorize or reconnect YouTube channel**, choose the Google account that owns the channel, and allow access.'],
        points: [
          'The account must already have a YouTube channel.',
          'Each YouTube post needs one MP4 video and a title. **Create post** has fields for the title and description.',
          'For each post you choose **Public**, **Unlisted** or **Private**. It starts on Private, so nothing goes public by accident.',
        ],
      },
      {
        id: 'linkedin', title: 'LinkedIn', where: 'Channels → Add a channel', image: 'channel-linkedin', alt: 'The Connect LinkedIn card',
        steps: ['Press **Authorize or reconnect LinkedIn** to connect your personal LinkedIn profile, and press **Allow** on LinkedIn.'],
        points: [
          'Posts can have text up to 3,000 characters, with one MP4 video or up to 10 photos.',
          '**Company pages** have their own card, **Connect LinkedIn Page**. LinkedIn has to approve Superstar for company pages first. Until then you see a message and nothing is connected.',
        ],
      },
      {
        id: 'x', title: 'X (Twitter)', where: 'Channels → Add a channel', image: 'channel-x', alt: 'The Connect X account card',
        steps: ['Press **Authorize or reconnect X account**. On X, tick **I trust this app** first, then press **Authorize app**.'],
        points: ['Posts can have text with one MP4 video or up to 4 photos.', 'Text over 280 characters is posted in full if the account has X Premium. Otherwise it becomes a numbered thread.', 'X counts every web address as 23 characters, even a short one like yourshop.in, and an emoji as 2. The counter in Create post counts the same way.'],
      },
      {
        id: 'slack', title: 'Slack', where: 'Channels → Add a channel', image: 'channel-slack', alt: 'The Connect Slack card',
        steps: ['Press **Authorize or reconnect Slack**, choose the Slack channel to post in, and press **Allow**.'],
        points: ['Each connection is one Slack channel. Connect again to add another.', 'For a private channel, invite the Superstar app to it in Slack first.'],
      },
      {
        id: 'discord', title: 'Discord', where: 'Channels → Add a channel', image: 'channel-discord', alt: 'The Connect Discord card with a list of channels',
        intro: 'First press **Add Superstar to your Discord server** and pick a server you own or where you have the Manage Server permission. Then come back to this card.',
        steps: ['Choose the text channel to post in.', 'Press **Connect channel**.'],
        note: 'A private channel is missing? Give the Superstar bot access to it in Discord, then reload the page.',
      },
      {
        id: 'telegram', title: 'Telegram', where: 'Channels → Add a channel', image: 'channel-telegram', alt: 'The Connect Telegram card',
        intro: 'Telegram channels are switched on one by one. [Contact us](/contact) first with your channel’s name and numeric ID. We tell you which bot to add as an admin with posting rights, and switch the ID on.',
        steps: ['Type the numeric ID, which starts with -100.', 'Press **Connect or refresh Telegram**.'],
      },
      {
        id: 'client-links', title: 'Let a client connect their own account', where: 'Channels → Client connect links', image: 'connect-links',
        alt: 'The Client connect links panel with one link created',
        intro: 'Your client signs in on the network themselves. They don’t share a password with you and don’t need a Superstar account.',
        steps: [
          'Choose the **network**.',
          'Type the **client’s name** if you like. They see it on the page.',
          'Press **Create connect link**.',
          'Press **Copy link** and send it. The line shows when it expires and whether it was opened. **Revoke** stops it at once.',
        ],
        note: 'A link works for 7 days and can be used several times, so send it only to that client.',
      },
      {
        id: 'client-page', title: 'What your client sees', image: 'connect-client', alt: 'The page a client sees after opening a connect link',
        steps: ['The client reads who is asking, presses **Continue**, signs in and allows access. The account then appears in your Channels.'],
      },
    ],
  },
  {
    slug: 'groups-and-slots', icon: '🗂️', title: 'Client groups and posting slots',
    summary: 'Sort channels by client and set the regular times you like to post.',
    sections: [
      {
        id: 'groups', title: 'Group channels by client', where: 'Channels → Channel groups and posting slots', image: 'groups',
        alt: 'The page for creating client groups',
        steps: [
          'Type a **group name**, such as a client or brand.',
          'Press **Create group**.',
          'Find a channel in the list and choose its **client group**.',
          'Press **Save group**. Repeat for the other channels.',
        ],
        points: ['You can then show just one client on the **calendar** and in the **Create post** channel list.'],
      },
      {
        id: 'slots', title: 'Set regular posting times', where: 'Channels → Channel groups and posting slots', image: 'slots',
        alt: 'Posting slots for one channel',
        intro: 'A posting slot is a weekly time, such as Monday at 10:00. The **Next free slot** button puts a post in the next empty one, so you don’t have to pick a time.',
        steps: [
          'The channel’s slots. **Remove** deletes one. Posts already scheduled don’t move.',
          'Choose a **day**.',
          'Choose a **time**, in your workspace’s time zone.',
          'Press **Add posting slot**.',
        ],
        note: 'If a post goes to several channels, Superstar looks for a slot they all share. Give channels you post to together the same days and times.',
      },
    ],
  },
  {
    slug: 'create-a-post', icon: '✍️', title: 'Create a post',
    summary: 'Write once, adjust it for each network, add media, then post now or schedule.',
    sections: [
      {
        id: 'overview', title: 'The Create post page', where: 'Create post', image: 'compose', alt: 'The Create post page with channels, text and preview',
        steps: [
          'Choose where the post goes.',
          'Write the text.',
          'Watch the **preview** of each network change as you type.',
          'Save it, send it for approval, post it or schedule it.',
        ],
      },
      {
        id: 'choose-channels', title: 'Choose channels', image: 'compose-channels', alt: 'The Channels card with a YouTube visibility choice',
        steps: [
          'Show only one **client group**, if you use groups.',
          '**Select all** chooses every channel shown. **Clear** starts again.',
          'Press a channel to choose it. Press again to remove it.',
          'For YouTube, choose **who can watch**. **Public**: everyone. **Unlisted**: anyone with the link. **Private**: only you and people you invite on YouTube.',
        ],
      },
      {
        id: 'customise', title: 'Write different text for each channel', image: 'compose-custom', alt: 'Custom text for one channel',
        steps: [
          '**All channels** holds the shared text. To change it for one network, open that channel’s tab and type there. The other channels keep the shared text. A dot marks a tab with its own text.',
          'YouTube has its own **Video title** and **Video description** fields. They start with your shared text until you change them. On Pinterest and Reddit, the first line is the title. **Back to shared text** drops a channel’s own version.',
          'The character count for each channel. Red means something must be fixed, and says what.',
          '**Insert signature** adds a [saved ending](/guide/tags-and-signatures), such as your address or hashtags.',
        ],
      },
      {
        id: 'formats', title: 'Post a Reel or a Story', image: 'compose-format', alt: 'Choosing Reel for a Facebook Page',
        steps: ['Open the channel’s tab.', 'Under **Post to … as**, choose **Post**, **Reel** or **Story**.'],
        points: [
          'Facebook Pages: Post, Reel or Story. Instagram: Post or Story, and any video post becomes a Reel.',
          'A Reel needs an MP4 video as the first file. A Story needs a photo or video.',
        ],
      },
      {
        id: 'media', title: 'Add photos and videos', image: 'compose-media', alt: 'The Media card with the library open',
        steps: [
          '**Add from library** opens files you uploaded before. Press it again to close the library.',
          '**Upload** adds a new file from your computer or phone.',
          'Files on this post, in order. **←** moves one earlier and **✕** takes it off.',
          'Press a file in the library to add it. Press again to remove it.',
        ],
        points: ['PNG or JPEG photos up to 2 MiB, and MP4 videos up to 20 MiB. Up to 10 files per post.'],
      },
      {
        id: 'network-limits', title: 'What each network accepts',
        table: {
          head: ['Network', 'Text', 'Media'],
          rows: [
            ['Facebook Page', '63,206 characters', 'Up to 10 photos, or a video'],
            ['Instagram', '2,200 characters', 'Photo or video needed, up to 10 photos'],
            ['YouTube', 'Title 100 characters, description about 4,900', 'One MP4 video needed'],
            ['LinkedIn', '3,000 characters', 'One MP4 video or up to 10 photos'],
            ['X', '280 characters, longer with Premium or as a thread', 'One MP4 video or up to 4 photos'],
            ['Slack', '4,000 characters', 'One photo or video'],
            ['Discord', '2,000 characters', 'One photo'],
            ['Telegram', '4,096 characters, or 1,024 with a photo', 'One photo'],
          ],
        },
      },
      {
        id: 'threads', title: 'Add a thread or first comment', image: 'compose-thread', alt: 'A thread item with a delay of five minutes',
        steps: [
          'Press **+ Add thread item**. You can add up to 25.',
          'Write the comment or the next part of the thread.',
          'Choose how many **minutes to wait** after the item before it, from 0 to 10,080 (7 days).',
        ],
        points: ['Thread items work on Facebook Pages, X, Slack, Telegram and Discord. Other channels get only the main post.'],
      },
      {
        id: 'options', title: 'Tags, repeat, date and time', image: 'compose-options', alt: 'The Options card with tags, repeat and date',
        steps: [
          'Choose **tags** to label the post. The first tag colours it on the calendar.',
          '**Repeat** posts it again every day, week or month, or at the other gaps in the list.',
          'Choose the **date and time**. This uses your device’s time. The calendar shows your workspace’s time zone.',
        ],
      },
      {
        id: 'preview', title: 'Check the preview', image: 'compose-preview', alt: 'A preview of an Instagram post',
        points: ['Each chosen channel has its own preview, with its own text, media and thread. The real post can look slightly different on the network.'],
      },
      {
        id: 'finish', title: 'Save, approve, post or schedule', image: 'compose-actions', alt: 'The six buttons at the bottom of Create post',
        steps: [
          '**Save draft** keeps it for later under **Posts → Drafts**.',
          '**Save as set** saves the channels, text, thread, tags and repeat as a starting point for new posts.',
          '**Submit for approval** sends it for review before anything is posted.',
          '**Next free slot** schedules it in the next empty [posting slot](/guide/groups-and-slots).',
          '**Post now** publishes it straight away.',
          '**Schedule** publishes it at the date and time you chose.',
        ],
        note: 'Editors only see **Save draft**, **Save as set** and **Submit for approval**, because someone else approves their posts. If a post isn’t ready, pressing a button lists what to fix first.',
      },
      {
        id: 'sets', title: 'Start from a saved set', image: 'compose-sets', alt: 'The Start from a set list',
        steps: ['Choose a set at the top of **Create post**. It fills in the channels, text, thread, tags and repeat. Change anything you like.'],
      },
    ],
  },
  {
    slug: 'posts-and-approvals', icon: '✅', title: 'Posts and approvals',
    summary: 'Find any post, approve it, ask a client to review it, and see what was published or failed.',
    sections: [
      {
        id: 'find', title: 'Find a post', where: 'Posts', image: 'posts', alt: 'The Posts page with status filters',
        steps: [
          'Filter by status. The number shows how many posts are in each.',
          '**Edit** changes a draft, a post waiting for approval or an approved post. **Duplicate** copies any post into a new draft.',
        ],
        points: [
          'Editing makes a new revision and turns the post back into a draft, so it must be approved again.',
          'A scheduled post can’t be edited. Cancel it, press **Duplicate**, then change the copy. To change only its time, drag it on the [calendar](/guide/calendar).',
          '**Create AI image** and **Create AI video** make media from the post’s text and use AI credits. A new image is added to the post. A new video replaces the post’s photos.',
        ],
      },
      {
        id: 'flow', title: 'How approval works',
        points: [
          '**1. Draft.** An editor writes the post and presses **Submit for approval**.',
          '**2. Awaiting approval.** Owners, admins and reviewers get a notification in the phone app, and on WhatsApp if they turned it on.',
          '**3. Approved.** A reviewer, admin, owner or client approves it.',
          '**4. Scheduled.** It has a time and goes out by itself.',
          '**5. Published**, or **Failed** with the reason shown.',
        ],
      },
      {
        id: 'approve', title: 'Approve a post', where: 'Posts → Awaiting approval', image: 'approve', alt: 'The Approve and post panel',
        steps: [
          'Check the **channels** and tick or untick them.',
          'To schedule it, choose a **date and time**. The label shows the time zone it uses, which is your workspace’s.',
          'Press **Approve & post now**, **Approve & schedule**, **Approve & use next free slot**, or **Approve only** to choose a time later.',
          'Or press **Create client review link** to ask a client first.',
        ],
        points: ['After **Approve only**, open **Posts → Approved** and press **Schedule post**, **Use next shared slot** or **Publish now**.'],
      },
      {
        id: 'client-review', title: 'Send a post to a client for review', where: 'Posts → Awaiting approval → Create client review link', image: 'review-client',
        alt: 'The Client review page',
        intro: 'Choose how long the link should work (1, 7 or 14 days), press **Create client review link**, then copy the link and send it. Copy it straight away, because it is shown only once. Your client opens it without an account and sees this page.',
        steps: [
          'They can write **feedback**.',
          '**Add comment** sends the feedback only.',
          '**Request changes** tells you the post needs work.',
          '**Approve revision** approves exactly this version.',
        ],
        points: [
          'Feedback appears under the post on the **Posts** page.',
          'If you edit the post, send a new link, because a link covers one version. **Revoke review link** stops a link early.',
        ],
      },
      {
        id: 'scheduled', title: 'Cancel a scheduled post', where: 'Posts → Scheduled', image: 'post-scheduled', alt: 'A scheduled post with cancel buttons',
        steps: ['**Cancel all pending** stops the post on every channel that hasn’t gone out yet.', '**Remove this channel** stops it on one channel only.'],
      },
      {
        id: 'published', title: 'Open a published post', where: 'Posts → Published', image: 'post-published', alt: 'A published post with links',
        points: ['Each channel has an **Open in …** link to the real post. In the phone app there is also a **Share** button.'],
      },
      {
        id: 'failed', title: 'Fix a failed post', where: 'Posts → Failed', image: 'post-failed', alt: 'A failed post with the reason',
        points: [
          'The reason is next to the channel. Most often, the channel must be reconnected under **Channels**.',
          'After fixing it, press **Duplicate**, check the copy, and post it again.',
          'If the status is **uncertain**, the network didn’t answer clearly. Check the network first, so you don’t post twice.',
        ],
      },
    ],
  },
  {
    slug: 'calendar', icon: '📅', title: 'Calendar',
    summary: 'See everything planned and drag posts to a new time.',
    sections: [
      {
        id: 'month', title: 'Use the calendar', where: 'Calendar', image: 'calendar', alt: 'The month calendar with scheduled and published posts',
        steps: [
          'Move to the previous or next period, or press **Today**.',
          'Switch between **Day**, **Week**, **Month** and **List**.',
          'Show one **client group**, then press **Apply**.',
          'Press a post to open it. **Drag** a scheduled post to another day to move it. In the Day view, drag it to another hour.',
          'What the colours mean: scheduled, publishing, published, needs attention, and ↻ for posts that repeat.',
        ],
        points: ['Times are in your workspace’s time zone.', 'The coloured edge of a post is its first tag.', 'Posts that have started publishing can’t be moved.'],
      },
      { id: 'week', title: 'Week view', where: 'Calendar → Week', image: 'calendar-week', alt: 'The week calendar', points: ['Shows more of each post’s text. Good for checking the week ahead.'] },
    ],
  },
  {
    slug: 'media-library', icon: '🖼️', title: 'Media library',
    summary: 'Keep your photos and videos in one place and use them in any post.',
    sections: [
      {
        id: 'library', title: 'Upload and organise files', where: 'Media', image: 'media', alt: 'The media library with one file’s details open',
        steps: [
          '**Search** by file name or description.',
          'Choose one or more files, then press **Upload**.',
          'Open **Edit details** to change the **name** and add **alt text**, a short description for people who can’t see the picture.',
          'Tick files and press **Remove selected from library** to tidy up.',
        ],
        points: ['PNG and JPEG up to 2 MiB, MP4 up to 20 MiB.', 'Images and videos made in AI Studio are saved here too.'],
      },
    ],
  },
  {
    slug: 'reminders', icon: '⏰', title: 'Reminders for profiles, Groups and WhatsApp',
    summary: 'For places no app can post to, Superstar reminds you and prepares everything.',
    sections: [
      {
        id: 'add', title: 'Add a reminder channel', where: 'Channels → Facebook profile, Group or other', image: 'channel-reminder', alt: 'The form for adding a reminder channel',
        intro: 'Facebook profiles, Facebook Groups, personal Instagram accounts and WhatsApp don’t let apps post. A reminder channel plans those posts like any other, then tells a person when it’s time.',
        steps: [
          'Choose **where it gets posted**: Facebook profile or Group, personal Instagram, WhatsApp Channel, Status or group, or another network.',
          'Give it a **name** you will recognise.',
          'Choose the **team member** who gets the reminder. Invite them in Team settings first if needed.',
          'Press **Add reminder channel**. That person gets a setup email.',
        ],
      },
      {
        id: 'post', title: 'Post a reminder', where: 'Reminders', image: 'reminders', alt: 'A reminder with text, image and buttons',
        intro: 'Choose the reminder channel when you create a post, and schedule it as usual. When it’s due, the person gets an email, plus a phone notification and a WhatsApp message if they turned those on. The message opens this page.',
        steps: [
          'Press **Copy text**.',
          '**Download** the picture or video.',
          'Press **Open …** to go to the network, then paste the text, add the file and post.',
          'Paste the **link** to your post here if you want to keep it.',
          'Press **Mark as posted**. It moves to the **Posted** list.',
        ],
      },
      {
        id: 'whatsapp', title: 'Get alerts on WhatsApp', where: 'Superstar logo → Your workspaces → Reminders on WhatsApp', image: 'whatsapp', alt: 'The WhatsApp number form',
        steps: ['Type your number **with the country code**, such as +91.', 'Tick the box to agree.', 'Press **Save WhatsApp number**.'],
        points: [
          'You get a message when a reminder is due, when a post waits for your approval, and when a scheduled post fails.',
          'To stop, clear the number and save.',
        ],
      },
    ],
  },
  {
    slug: 'inbox', icon: '💬', title: 'Inbox', summary: 'Read and answer comments from Facebook, Instagram and YouTube.',
    sections: [
      {
        id: 'reply', title: 'Read and reply to comments', where: 'Inbox', image: 'inbox', alt: 'The inbox with a reply being written',
        steps: [
          '**Refresh** loads the newest comments.',
          'Open **Reply** under a comment and write your answer.',
          'Press **Send reply**. It is posted publicly as your Page, account or channel.',
          '**View post** opens the post on the network.',
        ],
        points: [
          'You see comments on posts published from Superstar in the last 30 days, on Facebook Pages, Instagram and YouTube.',
          'Comments on other networks, and private messages, aren’t available.',
          'If a post says it needs comment access, reconnect that channel and allow comments.',
        ],
      },
    ],
  },
  {
    slug: 'analytics', icon: '📈', title: 'Analytics', summary: 'See likes, comments and shares of your posts, and your Telegram member counts.',
    sections: [
      {
        id: 'post-results', title: 'See how your posts did', where: 'Analytics → Post results', image: 'analytics-results',
        alt: 'Totals and a table of posts with their likes, comments and shares',
        intro: 'Shows the Facebook Page and Instagram posts you published from Superstar, with their likes and comments, plus shares for Facebook posts.',
        steps: [
          'Choose **7, 30 or 90 days** at the top, then press **Apply date range**.',
          'Read the totals, then the table: one row per post, newest first. Press a post’s text to open it on the network.',
          'Press **Refresh results** to check posts from the last 90 days now, 20 at a time. You can check the same post again after 5 minutes.',
        ],
        points: [
          'Results update by themselves: every hour for the first two days, then twice a day until the post is 30 days old. After that the last numbers stay until you press **Refresh results**.',
          'A dash (–) means the network didn’t give that number, for example when an Instagram account hides its likes.',
          'Only posts published from Superstar are listed, not posts you made on the network itself.',
        ],
      },
      {
        id: 'members', title: 'See member counts', where: 'Analytics', image: 'analytics', alt: 'Telegram member counts by day',
        steps: ['Press **Refresh member count** to record a new number. You can do this once every 5 minutes.'],
        points: [
          'Choose **7, 30 or 90 days** at the top, then press **Apply date range**.',
          'Member counts are for **Telegram**. Facebook and Instagram channels show **Post results** instead. Other channels say **Metrics are unavailable**, so check their results on the network itself.',
        ],
      },
    ],
  },
  {
    slug: 'ai-studio', icon: '✨', title: 'AI Studio', summary: 'Let AI write posts, draw images and make short videos.',
    sections: [
      {
        id: 'credits', title: 'How AI credits work',
        intro: 'Each job uses credits, and the price is on its button. If a job fails, the credits come back by themselves. Credits don’t expire.',
        table: {
          head: ['Job', 'Credits', 'What you get'],
          rows: [
            ['Social copy', '1', 'Text for a post, in a few seconds'],
            ['Image', '4', 'A square image, in under a minute'],
            ['Video', '75', 'A vertical video of about 8 seconds with sound, in 2 to 5 minutes'],
            ['Transcript', '3', 'The words spoken in one of your videos'],
          ],
        },
        note: 'Your balance is at the top of AI Studio.',
      },
      {
        id: 'text', title: 'Write a post', where: 'AI Studio → Generate social copy', image: 'studio-text', alt: 'A brief for AI text',
        steps: ['Describe the post you want, or paste text to improve. Say who it’s for, the tone and how long.', 'Press **Generate social copy**. The result appears under **Job history**. Copy it into a post and check it first.'],
      },
      {
        id: 'image', title: 'Make an image', where: 'AI Studio → Generate image', image: 'studio-image', alt: 'A description for an AI image',
        steps: ['Describe the picture: the subject, place, light and style.', 'Press **Generate image**. The image is also saved in your **Media** library.'],
      },
      {
        id: 'video', title: 'Make a video', where: 'AI Studio → Generate video', image: 'studio-video', alt: 'A description for an AI video',
        steps: ['Describe the subject, setting, action and style.', 'Press **Generate video**. You can leave the page while it works.'],
      },
      {
        id: 'history', title: 'See your results', where: 'AI Studio → Job history', image: 'studio-history', alt: 'AI job history',
        steps: ['**Check job status** reloads the list.', '**Cancel queued generation** stops a job that hasn’t started, and returns its credits.', '**Download** saves the result to your device.'],
        points: ['**Credit activity**, under the list, shows every credit added or used.'],
      },
      {
        id: 'transcribe', title: 'Turn speech into text', where: 'AI Studio → Workspace video → Transcribe audio',
        points: [
          'Choose an MP4 already in your library, or upload one under **Workspace video**. Then press **Start transcription**.',
          'The text appears in the job history. Use it for captions or a post.',
          '**Clip video**, for cutting out a short part, isn’t switched on yet.',
        ],
      },
    ],
  },
  {
    slug: 'automations', icon: '⚡', title: 'Automations', summary: 'Turn news and blog articles into posts that wait for your approval.',
    sections: [
      {
        id: 'set-up', title: 'Set up a feed', where: 'Automations', image: 'automation-new', alt: 'The form for a new automation',
        intro: 'Superstar checks each source every 15 minutes. AI skips articles that don’t fit your topic and writes a post about each of the others. Nothing is published until someone approves it. Owners and admins can set this up.',
        steps: [
          'Type your **topic**, such as “baking trends”.',
          'Tick one or more **sources**, or tick **My own feed link** and paste a blog, news or YouTube feed address.',
          'Describe your **brand, audience and tone**, so the posts sound like you.',
          'Tick the **channels** for the new posts.',
          'Press **Start these feeds**.',
        ],
        points: [
          '**Also create a matching image** adds an AI image to each post. Instagram needs this.',
          '**After I approve a post, schedule it automatically** puts it in the next free [posting slot](/guide/groups-and-slots).',
          'It costs 1 AI credit for each article checked, plus 4 for each image. Each source sends up to 3 new articles per check.',
        ],
      },
      {
        id: 'feed', title: 'Manage a feed', where: 'Automations → Feeds', image: 'automation-feed', alt: 'One feed with its latest articles',
        steps: ['Open a post the AI wrote.', '**Run now** checks the source straight away.', '**Pause rule** stops this feed. Press **Enable rule** to start it again.'],
        points: ['The list shows what happened to each article, and why any were skipped.'],
      },
      {
        id: 'queue', title: 'Approve the posts', where: 'Automations → Awaiting approval', image: 'automation-queue', alt: 'AI-written posts awaiting approval',
        steps: [
          'Tabs for each stage: queued, writing, awaiting approval, approved and posted, skipped, and failed.',
          '**Stop all automations** pauses every feed at once, so no more credits are used. **Resume** starts them again.',
          'Check the post, and read the **AI suggestions** on why it matters and when to post.',
          'Approve it as you would [any other post](/guide/posts-and-approvals), or press **Edit** first.',
        ],
        note: 'AI can get facts wrong. Always read the post and check the original article before approving.',
      },
      {
        id: 'webhooks', title: 'Tell another system when a post goes out', where: 'Automations → Manage outbound webhooks', image: 'webhooks', alt: 'The outbound webhooks form',
        intro: 'For developers. A webhook sends a signed `post.published` message to your own server each time a post is published. It has to be switched on for your address first: [contact us](/contact) with the HTTPS address.',
        steps: ['Give it a **name**.', 'Type the approved **HTTPS address**.', 'Press **Create webhook** and copy the **signing secret**. It is shown only once.'],
        points: ['YouTube posts don’t send webhooks.'],
      },
    ],
  },
  {
    slug: 'tags-and-signatures', icon: '🏷️', title: 'Tags, signatures and sets', summary: 'Colour-code posts and reuse text you type often.',
    sections: [
      {
        id: 'tags', title: 'Tags', where: 'Tags & signatures', image: 'tags', alt: 'The list of tags',
        steps: ['Change a tag’s **name or colour**, then press **Save**. **Delete** removes it from all posts.', 'Type a **new tag name** and choose its colour beside it.', 'Press **Add tag**.'],
        points: ['The first tag you choose on a post colours it on the calendar.'],
      },
      {
        id: 'signatures', title: 'Signatures', where: 'Tags & signatures → Signatures', image: 'signatures', alt: 'A saved signature',
        intro: 'A signature is an ending you use often, such as your address, website or hashtags.',
        steps: ['Write the **text**.', 'Tick **Add to new posts automatically** to make it the default for every new post.', 'Press **Add a signature** to make another one.'],
      },
      {
        id: 'sets', title: 'Saved sets', where: 'Tags & signatures → Saved sets',
        points: ['A set keeps channels, text, thread, tags and repeat together. Make one with **Save as set** in [Create post](/guide/create-a-post#finish). Delete old ones here.'],
      },
    ],
  },
  {
    slug: 'team', icon: '👥', title: 'Team and settings', summary: 'Invite people, choose what they can do, and manage API keys.',
    sections: [
      {
        id: 'invite', title: 'Invite a teammate', where: 'Team settings', image: 'team', alt: 'Team settings with the invitation form',
        steps: [
          'Everyone in the workspace, with their role.',
          'Type the person’s **email address**.',
          'Choose their **role**.',
          'Press **Send invitation**. They have 7 days to sign in with that address and press **Accept invitation**.',
        ],
        points: ['Invitations nobody has accepted yet also count towards the team size on your plan.'],
      },
      {
        id: 'roles', title: 'What each role can do',
        table: {
          head: ['Role', 'Create and edit', 'Approve', 'Channels, team and settings'],
          rows: [
            ['Owner', 'Yes', 'Yes', 'Yes, and can delete the workspace and invite admins'],
            ['Admin', 'Yes', 'Yes', 'Yes'],
            ['Editor', 'Yes. Can also schedule approved posts', 'No', 'No'],
            ['Reviewer', 'No', 'Yes', 'No'],
            ['Viewer', 'No, can only look', 'No', 'No'],
          ],
        },
      },
      {
        id: 'time-zone', title: 'Change the time zone', where: 'Team settings → Time zone', image: 'time-zone', alt: 'The Time zone section of Team settings',
        steps: ['Choose your **time zone**, such as Asia/Kolkata.', 'Press **Save time zone**.'],
        points: [
          'The calendar, posting slots and approval times use it. Only owners and admins can change it.',
          'Posts already scheduled still go out at the same moment. The calendar just shows that moment in the new time zone.',
          'Posting slots keep their clock time: a 10:00 slot becomes 10:00 in the new time zone.',
        ],
      },
      {
        id: 'api-keys', title: 'API keys for developers', where: 'Team settings → Manage API keys', image: 'api-keys', alt: 'The form for creating an API key',
        steps: [
          'Name the key after what will use it.',
          'Choose when it **expires**: 7, 30 or 90 days.',
          'Tick only the **access** it needs.',
          'Press **Create API key** and copy it. It is shown only once.',
        ],
        points: ['**Open API documentation** on that page explains every request.', 'YouTube channels and posts aren’t available through the API.'],
        note: 'Keep the key secret. If it leaks, press **Revoke** at once and make a new one.',
      },
      {
        id: 'delete', title: 'Delete a workspace', where: 'Team settings → Delete workspace', image: 'delete-workspace', alt: 'The Delete workspace section',
        points: ['Only an owner can do this. Type the workspace’s exact name to confirm.', 'Everything in it is deleted for everyone, for good. If you have a paid plan, cancel it first.'],
      },
      {
        id: 'language', title: 'Use Superstar in your language', where: 'Your workspaces → Language, or the account menu (your initial, top right)',
        intro: 'Superstar\'s menus, buttons and messages are available in English, Hindi, Spanish, French, German, Portuguese (Brazil), Indonesian, Japanese and Arabic. On your first visit it offers your own language.',
        steps: [
          'Open the list with the globe icon. It is on **Your workspaces**, in the account menu, on the sign-in page and at the bottom of the website.',
          'Choose a language. The page changes straight away and Superstar remembers it on this device.',
        ],
        note: 'Your posts are not translated, and everyone on the team can use a different language. This guide, the legal pages and emails are in English.',
      },
      {
        id: 'delete-account', title: 'Delete your account', where: 'Your workspaces → Delete account',
        intro: 'You can delete your Superstar account yourself, on the website or in the app.',
        steps: [
          'Open your list of workspaces and scroll down to **Delete account**.',
          'Check the workspaces listed there. They belong only to you, so they are deleted too.',
          'Type your **email address** and press **Delete my account**.',
        ],
        points: [
          'It happens straight away and can’t be undone.',
          'You leave workspaces that someone else owns. Those stay as they are.',
          'If one of your workspaces has a paid plan, cancel it first.',
        ],
      },
    ],
  },
  {
    slug: 'plans-and-credits', icon: '💳', title: 'Plans and AI credits', summary: 'Choose a plan, buy AI credits, or cancel.', purchase: true,
    sections: [
      {
        id: 'billing', title: 'Manage your plan', where: 'Usage and billing', image: 'billing', alt: 'The Plan and billing page', purchase: true,
        intro: 'Only owners and admins see this page. See [all plans and prices](/pricing).',
        steps: [
          'Your **plan**, when it renews, and how many channels and team members you use.',
          '**Cancel at end of billing month** stops the renewal. You keep the plan until that date.',
          '**Buy credits** for AI Studio and automations. This is a one-time payment.',
        ],
        points: [
          'To upgrade from Free, press **Subscribe** under a plan and pay on Razorpay’s secure page. Plans renew every month until you cancel.',
          'To switch between paid plans, cancel and subscribe to the new one when it ends, or [contact us](/contact) to switch now.',
          'If you have more channels than your plan allows, you can’t schedule new posts until you upgrade or disconnect some.',
          'See the [refund policy](/legal/refunds).',
        ],
      },
    ],
  },
  {
    slug: 'mobile-app', icon: '📱', title: 'The phone app', summary: 'Everything on the website, plus the camera, notifications and app lock.',
    sections: [
      {
        id: 'app', title: 'Use Superstar on your phone', image: 'phone-overview', alt: 'The overview in the phone app',
        intro: 'Get **Superstar** from your phone’s app store (the [home page](/) links to it) and sign in with the same account. Your workspaces, posts and settings are the same as on the website.',
        points: ['Swipe the menu at the top sideways to reach every page.', 'Press **+** to create a post.', 'Hold down the app’s icon on your home screen for shortcuts to **New post**, **Approvals** and **Calendar**.'],
      },
      {
        id: 'photo', title: 'Post a photo from your camera', where: 'Create post → Media', image: 'phone-photo', alt: 'Take photo and Photo library buttons in the app',
        steps: ['**Take photo** opens the camera and adds the picture to the post.', '**Photo library** adds a picture already on your phone.'],
      },
      {
        id: 'share', title: 'Share a published post', where: 'Posts → Published', image: 'phone-share', alt: 'The Share button next to a published post',
        steps: ['Press **Share** to send the link through WhatsApp, email or any other app.'],
      },
      {
        id: 'notifications', title: 'Notifications',
        points: ['Allow notifications when the app asks. You are told when a post waits for your approval, when your post is published or fails, and when a reminder is due.', 'Press a notification to open the right page.'],
      },
      {
        id: 'lock', title: 'Lock the app', where: 'Superstar logo → Your workspaces → App lock', image: 'phone-lock', alt: 'The App lock setting',
        points: ['Press **Turn on App lock**. Superstar then asks for your face or fingerprint when you open it, and after a minute away.'],
      },
    ],
  },
  {
    slug: 'help', icon: '🛟', title: 'Fix common problems', summary: 'Quick answers when something doesn’t work.',
    sections: [
      {
        id: 'wrong-account', title: 'The wrong account was connected',
        points: ['The network used the account already signed in on your browser. Disconnect the channel, sign out of that network (or use a private window), then connect again.'],
      },
      {
        id: 'cant-post', title: 'Schedule or Post now doesn’t send the post',
        points: ['Read the red list that appears above the buttons. It says what is missing.', 'Choose at least one channel and write some text.', 'Fix anything it names for a channel. For example, Instagram needs a photo, YouTube needs an MP4 video, or the text is too long.', 'If you only see **Submit for approval**, your role is Editor. Someone else approves the post.'],
      },
      {
        id: 'no-slot', title: '“No free posting slot was found”',
        points: ['Add [posting slots](/guide/groups-and-slots#slots) for that channel. If you chose several channels, they need at least one slot at the same day and time.'],
      },
      {
        id: 'time', title: 'A post is at the wrong time',
        points: ['**Create post** uses your device’s time, the **calendar** and the **approval panel** use the workspace’s time zone.', 'If the calendar shows the wrong time zone, an owner or admin can [change it in Team settings](/guide/team#time-zone).'],
      },
      {
        id: 'upload', title: 'A file won’t upload',
        points: ['Photos must be PNG or JPEG under 2 MiB. Videos must be MP4 under 20 MiB. Save the file smaller or in another format, then try again.'],
      },
      {
        id: 'no-email', title: 'Emails don’t arrive',
        points: ['Check spam and promotions, and make sure the address is spelled correctly. Sign-in links stop working after 15 minutes, so ask for a new one if you waited.'],
      },
      {
        id: 'contact', title: 'Still stuck?',
        points: ['[Contact us](/contact). Tell us your workspace’s name and, for a post that failed, the message shown on it. Never send us a password.'],
      },
    ],
  },
];

export const findTopic = (slug: string) => guideTopics.find((topic) => topic.slug === slug);
