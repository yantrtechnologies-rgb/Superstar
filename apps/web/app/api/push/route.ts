import { registerPushDevice, unregisterPushDevice } from '@cadencedesk/data';
import { z } from 'zod';
import { auth } from '../../../auth';

const token = z.string().regex(/^[\w:.-]{20,4096}$/);
const device = z.object({ token, platform: z.enum(['android', 'ios']) });

async function signedInUser() {
  const session = await auth();
  // Same rule as the rest of the app: unconfirmed accounts cannot use it.
  return session?.user?.id && session.user.verified ? session.user.id : null;
}

/** The Superstar mobile app registers (POST) or forgets (DELETE) its push notification token for the signed-in user. */
export async function POST(request: Request) {
  const userId = await signedInUser();
  if (!userId) return new Response(null, { status: 401 });
  const parsed = device.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  await registerPushDevice(userId, parsed.data.token, parsed.data.platform);
  return new Response(null, { status: 204 });
}

export async function DELETE(request: Request) {
  const userId = await signedInUser();
  if (!userId) return new Response(null, { status: 401 });
  const parsed = z.object({ token }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  await unregisterPushDevice(userId, parsed.data.token);
  return new Response(null, { status: 204 });
}
