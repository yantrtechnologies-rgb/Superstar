import type { workspacePostResults } from '@cadencedesk/data';
import { refreshResultsAction } from './actions';
import { msg } from '../../../../lib/i18n';
import { getT } from '../../../../lib/i18n-server';

type Row = Awaited<ReturnType<typeof workspacePostResults>>[number];
type Metric = 'likes' | 'comments' | 'shares' | 'saves' | 'views' | 'reach';

const metrics: [Metric, string][] = [
  ['likes', msg('Likes')], ['comments', msg('Comments')], ['shares', msg('Shares')], ['saves', msg('Saves')], ['views', msg('Views')], ['reach', msg('Reach')],
];
const networks: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', 'instagram-direct': 'Instagram' };
const formats = { post: '', reel: ' Reel', story: ' Story' } as const;

/** Likes, comments and other results of the Facebook and Instagram posts published in the chosen period. */
export async function PostResults({ rows, workspace, days, date, canRefresh }: {
  rows: Row[]; workspace: string; days: number; date: Intl.DateTimeFormat; canRefresh: boolean;
}) {
  const t = await getT();
  const number = new Intl.NumberFormat(t.locale);
  // Likes and comments always show; the others only when a network has given them for at least one post.
  const shown = metrics.filter(([key]) => key === 'likes' || key === 'comments' || rows.some(({ result }) => result?.[key] != null));
  const checked = rows.flatMap(({ result }) => result?.collectedAt ? [result.collectedAt.getTime()] : []);
  return (
    <section aria-labelledby="post-results">
      <h2 id="post-results">{t('Post results')}</h2>
      <p>{t('Facebook Page and Instagram posts published from Superstar in the last {days} days. Results update by themselves for 30 days after a post goes out.', { days })}</p>
      {rows.length ? (<>
          <div className="stat-grid results-totals">
            <div className="stat-card"><span>{t('Posts')}</span><strong>{number.format(rows.length)}</strong></div>
            {/* Reach isn't added up: the same person can see several posts. */}
            {shown.filter(([key]) => key !== 'reach').map(([key, label]) => {
              const values = rows.flatMap(({ result }) => result?.[key] ?? []);
              return <div className="stat-card" key={key}><span>{t(label)}</span><strong>{values.length ? number.format(values.reduce((sum, value) => sum + value, 0)) : '–'}</strong></div>;
            })}
          </div>
          {/* Roles are spelled out because the phone layout’s CSS would otherwise hide the table from screen readers. */}
          <div className="results-table" role="region" aria-labelledby="post-results" tabIndex={0}>
            <table role="table">
              <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">{t('Post')}</th>{shown.map(([key, label]) => <th key={key} scope="col" role="columnheader">{t(label)}</th>)}</tr></thead>
              <tbody role="rowgroup">{rows.map((row) => {
                const title = row.excerpt || t('Post without text');
                return (
                  <tr key={row.id} role="row">
                    <th scope="row" role="rowheader">
                      {row.permalink ? <a href={row.permalink} target="_blank" rel="noreferrer">{title}</a> : title}
                      <small>{row.channel.name} · {networks[row.channel.provider]}{formats[row.format] && ` ${t(formats[row.format])}`}{row.startedAt && <> · <time dateTime={row.startedAt.toISOString()}>{date.format(row.startedAt)}</time></>}</small>
                      {!row.result && <small>{t('Not checked yet. Press Refresh results to check it.')}</small>}
                      {row.result?.error && <small>{row.format === 'story' ? t('Results of a Story are only available while it is showing.') : row.result.error}</small>}
                    </th>
                    {shown.map(([key, label]) => <td key={key} role="cell" data-label={t(label)}>{row.result?.[key] == null ? '–' : number.format(row.result[key])}</td>)}
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
          <p className="muted-line results-note">
            {checked.length > 0 && <>{t('Last updated {max}.', { max: date.format(Math.max(...checked)) })} </>}
            {t('A dash means the network didn’t give that number.')}{rows.length === 100 && ` ${t('Showing the 100 newest posts.')}`}
          </p>
        </>) : <p>{t('No Facebook or Instagram posts were published in this period.')}</p>}
      {canRefresh && rows.length > 0 && (<form action={refreshResultsAction}>
          <input type="hidden" name="workspace" value={workspace} />
          <input type="hidden" name="days" value={days} />
          <button type="submit">{t('Refresh results')}</button>
        </form>)}
    </section>
  );
}
