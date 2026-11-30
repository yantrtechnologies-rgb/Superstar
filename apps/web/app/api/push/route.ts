import { registerPushDevice, unregisterPushDevice } from '@cadencedesk/data';
import { z } from 'zod';
import { auth } from '../../../auth';

const device = z.object({ token: z.string().min(20).max(4096), platform: z.enum(['android', 'ios']) });

/** The Superstar mobile app registers (POST) or forgets (DELETE) its push notification token for the signed-in user. */
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response(null, { status: 401 });
  const parsed = device.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  await registerPushDevice(session.user.id, parsed.data.token, parsed.data.platform);
  return new Response(null, { status: 204 });
}

export async function DELETE(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response(null, { status: 401 });
  const parsed = device.pick({ token: true }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  await unregisterPushDevice(session.user.id, parsed.data.token);
  return new Response(null, { status: 204 });
}
