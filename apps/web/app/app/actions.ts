'use server';

import {
  acceptInvitation, createWorkspace, inviteMember, ownerInvitationRoles, PasswordLoginError, passwordSchema, setUserPassword,
  WorkspaceAccessError,
  PlanLimitError,
  AccountDeletionError, deleteAccount, deleteWorkspace, WorkspaceDeletionError, updateWorkspaceTimeZone, unregisterPushDevice, prisma, setWhatsappNumber, WhatsappNumberError,
} from '@cadencedesk/data';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { auth, signOut } from '../../auth';
import { chosenPlanCookie, readChosenPlan } from '../../lib/chosen-plan';
import { emailConfig, sessionCookie } from '../../lib/auth-config';
import { deliverEmail } from '../../lib/mail';
import { requireUser } from '../../lib/require-user';

const workspaceFields = z.object({
  name: z.string().trim().min(1).max(80),
  timeZone: z.string().max(100).refine((value) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }),
});
const invitationFields = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,64}$/),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  role: z.enum(ownerInvitationRoles),
});

export async function createWorkspaceAction(form: FormData) {
  const user = await requireUser();
  const fields = workspaceFields.safeParse({ name: form.get('name'), timeZone: form.get('timeZone') });
  const connecting = form.get('intent') === 'channels';
  if (!fields.success) redirect(connecting ? '/app?status=invalid-workspace&intent=channels' : '/app?status=invalid-workspace');
  const workspace = await createWorkspace(user.id, fields.data.name, fields.data.timeZone);
  // A plan chosen on the pricing page continues straight to its payment step.
  const plan = await readChosenPlan();
  if (plan && !connecting) {
    (await cookies()).delete(chosenPlanCookie);
    redirect(`/app/${workspace.slug}/billing?plan=${plan}`);
  }
  redirect(`/app/${workspace.slug}${connecting ? '/channels' : ''}`);
}

export async function inviteMemberAction(form: FormData) {
  const user = await requireUser();
  const fields = invitationFields.safeParse({ slug: form.get('slug'), email: form.get('email'), role: form.get('role') });
  if (!fields.success) redirect('/app?status=invalid-invitation');
  const { slug, email, role } = fields.data;
  const settings = `/app/${slug}/settings`;
  const config = emailConfig();
  if (!config) redirect(`${settings}?status=email-unavailable`);
  let workspaceName;
  let invitationId;
  try {
    ({ name: workspaceName, invitationId } = await inviteMember(user.id, slug, email, role));
  } catch (error) {
    if (error instanceof PlanLimitError) redirect(`${settings}?status=seat-limit`);
    if (error instanceof WorkspaceAccessError) redirect(`${settings}?status=invitation-unavailable`);
    throw error;
  }
  try {
    // Say who is inviting and to what: a named person and workspace reads as real mail, to people and to spam filters.
    const inviter = (await prisma.user.findUnique({ where: { id: user.id }, select: { name: true } }))?.name?.trim() || user.email;
    const clean = (value: string) => value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 80);
    await deliverEmail(
      email,
      `${clean(inviter)} invited you to ${clean(workspaceName)} on Superstar`,
      `${clean(inviter)} invited you to ${clean(workspaceName)}`,
      `${clean(inviter)}${inviter === user.email ? '' : ` (${user.email})`} invited you to join the ${clean(workspaceName)} workspace on Superstar as ${
        role === 'ADMIN' ? 'an admin' : role === 'EDITOR' ? 'an editor' : `a ${role.toLowerCase()}`}. Superstar is where the team plans, approves and schedules its social media posts. `
        + `Sign in with this email address (${email}) and accept the invitation from your workspace list. The invitation is open for seven days.`,
      // Lands on the invited person's own account, even where someone else is signed in on that browser.
      new URL(`/login/for?invite=${invitationId}`, config.url).href,
      'Open Superstar',
    );
  } catch {
    redirect(`${settings}?status=email-failed`);
  }
  redirect(`${settings}?status=invited`);
}

export async function updateTimeZoneAction(form: FormData) {
  const user = await requireUser();
  const slug = z.string().regex(/^[a-z0-9-]{1,64}$/).safeParse(form.get('slug'));
  if (!slug.success) redirect('/app');
  const settings = `/app/${slug.data}/settings`;
  const timeZone = workspaceFields.shape.timeZone.safeParse(form.get('timeZone'));
  if (!timeZone.success) redirect(`${settings}?status=time-zone-invalid#time-zone`);
  try {
    await updateWorkspaceTimeZone(user.id, slug.data, timeZone.data);
  } catch (error) {
    if (error instanceof WorkspaceAccessError) redirect(`${settings}?status=time-zone-denied#time-zone`);
    throw error;
  }
  revalidatePath(`/app/${slug.data}`, 'layout');
  redirect(`${settings}?status=time-zone-saved#time-zone`);
}

export async function deleteWorkspaceAction(form: FormData) {
  const user = await requireUser();
  const slug = z.string().regex(/^[a-z0-9-]{1,64}$/).safeParse(form.get('slug'));
  if (!slug.success) redirect('/app');
  const typedName = String(form.get('confirmName') ?? '').slice(0, 200);
  try {
    await deleteWorkspace(user.id, slug.data, typedName);
  } catch (error) {
    if (error instanceof WorkspaceDeletionError) redirect(`/app/${slug.data}/settings?status=delete-${error.reason}#delete-workspace`);
    throw error;
  }
  redirect('/app?status=workspace-deleted');
}

export async function deleteAccountAction(form: FormData) {
  const user = await requireUser();
  let email: string;
  try {
    email = await deleteAccount(user.id, String(form.get('confirmEmail') ?? '').slice(0, 254));
  } catch (error) {
    if (error instanceof AccountDeletionError) redirect(`/app?status=delete-${error.reason}#delete-account`);
    throw error;
  }
  const config = emailConfig();
  if (config) {
    // The account is already gone, so a failed email must not look like a failed deletion.
    await deliverEmail(
      email, 'Your Superstar account was deleted', 'Your account was deleted',
      'Your Superstar account and the workspaces only you owned were permanently deleted. If you did not do this, contact us straight away.',
      new URL('/contact', config.url).href, 'Contact us',
    ).catch((error: unknown) => console.error(JSON.stringify({ event: 'account.deleted_email_failed', name: (error as Error)?.name })));
  }
  const cookie = sessionCookie();
  const store = await cookies();
  // A __Secure- cookie can only be cleared with the Secure flag.
  store.set(cookie.name, '', { httpOnly: true, sameSite: 'lax', path: '/', secure: cookie.secure, maxAge: 0 });
  store.delete('superstar_push');
  redirect('/login?status=account-deleted');
}

export async function acceptInvitationAction(form: FormData) {
  const user = await requireUser();
  const invitationId = z.uuid().safeParse(form.get('invitationId'));
  if (!invitationId.success) redirect('/app?status=invalid-invitation');
  let workspace;
  try {
    workspace = await acceptInvitation(user.id, invitationId.data);
  } catch (error) {
    if (error instanceof PlanLimitError) redirect('/app?status=seat-limit');
    if (error instanceof WorkspaceAccessError) redirect('/app?status=invitation-unavailable');
    throw error;
  }
  redirect(`/app/${workspace.slug}`);
}

/** Signs out so the person an emailed link was meant for can sign in instead. */
export async function switchAccountAction() {
  await logoutAction('/login');
}

export async function logoutAction(to?: unknown) {
  // In the mobile app, stop this phone getting the signed-out person's notifications.
  const store = await cookies();
  const pushToken = store.get('superstar_push')?.value;
  if (pushToken) {
    const session = await auth().catch(() => null);
    if (session?.user?.id) await unregisterPushDevice(session.user.id, decodeURIComponent(pushToken)).catch(() => undefined);
    store.delete('superstar_push');
  }
  // Used as a form action too, where the argument is the form data: only the one known path counts.
  await signOut({ redirectTo: to === '/login' ? '/login' : '/' });
}

/** Saves or removes the WhatsApp number this person's reminders also go to. */
export async function whatsappNumberAction(form: FormData) {
  const user = await requireUser();
  let status = 'whatsapp-saved';
  try {
    const result = await setWhatsappNumber(user.id, { number: String(form.get('number') ?? '').slice(0, 40), consent: form.get('consent') === 'on' });
    if (result === 'removed') status = 'whatsapp-removed';
  } catch (error) {
    if (!(error instanceof WhatsappNumberError)) throw error;
    status = error.message.startsWith('Tick') ? 'whatsapp-consent' : 'whatsapp-invalid';
  }
  redirect(`/app?status=${status}#whatsapp`);
}

export async function setPasswordAction(form: FormData) {
  const user = await requireUser();
  const password = passwordSchema.safeParse(form.get('password'));
  if (!password.success) redirect('/app?status=password-weak');
  if (form.get('password') !== form.get('confirm')) redirect('/app?status=password-mismatch');
  try {
    await setUserPassword(user.id, password.data, String(form.get('current') ?? '') || undefined);
  } catch (error) {
    if (error instanceof PasswordLoginError) redirect('/app?status=password-current');
    throw error;
  }
  redirect('/app?status=password-saved');
}

