import type { DatabaseState } from '../../lib/db-wake';
import { getT } from '../../lib/i18n-server';

/** Shown instead of the sign-in forms while the database starts; the page reloads itself. */
export async function DatabaseWaking({ state }: { state: Exclude<DatabaseState, { ready: true }> }) {
  const t = await getT();
  const seconds = state.status === 'firewall' ? 8 : 30;
  return (
    <>
      <meta httpEquiv="refresh" content={String(seconds)} />
      <p role="status" className="status-info">{t(state.message)}</p>
    </>
  );
}
