import { appBounce } from '../../../../lib/app-return';
import { completeGoogleBusinessConnection, PlanLimitError, ProviderConfigurationError, WorkspaceAccessError } from '@cadencedesk/data';
import { requireUser } from '../../../../lib/require-user';

function sendBack(path: string) {
  return new Response(null, { status: 303, headers: { Location: path, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}

/** Where GoogleBusiness sends the workspace manager back after they approve Superstar. */
export async function GET(request: Request) {
  const bounce = await appBounce(request);
  if (bounce) return bounce;
  const params = new URL(request.url).searchParams;
  const user = await requireUser();
  try {
    const result = await completeGoogleBusinessConnection(user.id, params.get('state') ?? '',
      params.has('error') ? undefined : params.get('code')?.slice(0, 4096));
    return sendBack(`/app/${result.slug}/channels?status=${result.reason}`);
  } catch (error) {
    if (error instanceof PlanLimitError) return sendBack(`/app/${error.slug}/channels?status=plan-limit`);
    if (!(error instanceof ProviderConfigurationError || error instanceof WorkspaceAccessError)) throw error;
    return sendBack('/app?status=oauth-invalid');
  }
}