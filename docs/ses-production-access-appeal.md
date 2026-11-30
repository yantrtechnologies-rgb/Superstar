# Amazon SES production access: appeal for case 179604676600045

Reply to the case in the AWS Support Center:
https://support.console.aws.amazon.com/support/home?region=ap-southeast-2#/case/?displayId=179604676600045

Paste the text below as the reply.

---

Hello,

Thank you for reviewing our request. Please reconsider it with the details below.

Superstar (https://superstar.xolnet.in) is a social media scheduling web app operated by XOLNET TECHNOLOGIES PRIVATE
LIMITED (CIN U62090OD2026PTC056154), Sambalpur, Odisha, India. Contact: xolnettechnologies@gmail.com. Privacy policy:
https://superstar.xolnet.in/legal/privacy

We send transactional email only, one message per user action, from no-reply@xolnet.in in the ap-southeast-2 Region:
1. Sign-in and email-confirmation links, sent when a person signs up or asks to sign in on superstar.xolnet.in.
2. Workspace invitations, sent when a workspace owner invites a named colleague or client by email.
3. Post reminders, sent to a workspace member who set up a reminder for their own scheduled posts.

We never send marketing, newsletters or bulk mail, never buy or import lists, and never email anyone who has not signed
up or been individually invited by an account owner.

Expected volume: under 200 emails a day at launch, under 1,000 a day within a year.

Bounces and complaints: the SES account-level suppression list is enabled for bounces and complaints, so an address
that bounces or complains is never emailed again. xolnet.in uses Easy DKIM (2048-bit), a custom MAIL FROM domain
(bounce.xolnet.in) with SPF, and DMARC (p=quarantine). Every email names our company and says why the person received
it, and people can delete their account at https://superstar.xolnet.in/legal/data-deletion

Example email (invitation):
Subject: Superstar workspace invitation
Body: "Join <workspace name>. Sign in with this email address and accept the invitation from your workspace list within
seven days. [Open Superstar]" followed by our company name and a line explaining why it was received.

Thank you,
XOLNET TECHNOLOGIES PRIVATE LIMITED
