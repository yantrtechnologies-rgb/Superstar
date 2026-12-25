import type { workspacePostResults } from '@cadencedesk/data';
import { refreshResultsAction } from './actions';

type Row = Awaited<ReturnType<typeof workspacePostResults>>[number];
type Metric = 'likes' | 'comments' | 'shares' | 'saves' | 'views' | 'reach';

const metrics: [Metric, string][] = [
  ['likes', 'Likes'], ['comments', 'Comments'], ['shares', 'Shares'], ['saves', 'Saves'], ['views', 'Views'], ['reach', 'Reach'],
];
const networks: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', 'instagram-direct': 'Instagram' };
const formats = { post: '', reel: ' Reel', story: ' Story' } as const;
const number = new Intl.NumberFormat('en');

/** Likes, comments and other results of the Facebook and Instagram posts published in the chosen period. */
export function PostResults({ rows, workspace, days, date, canRefresh }: {
  rows: Row[]; workspace: string; days: number; date: Intl.DateTimeFormat; canRefresh: boolean;
}) {
  // Likes and comments always show; the others only when a network has given them for at least one post.
  const shown = metrics.filter(([key]) => key === 'likes' || key === 'comments' || rows.some(({ result }) => result?.[key] != null));
  const checked = rows.flatMap(({ result }) => result?.collectedAt ? [result.collectedAt.getTime()] : []);
  return (
    <section aria-labelledby="post-results">
      <h2 id="post-results">Post results</h2>
      <p>Facebook Page and Instagram posts published from Superstar in the last {days} days. Results update by themselves for 30 days after a post goes out.</p>
      {rows.length ? (
        <>
          <div className="stat-grid results-totals">
            <div className="stat-card"><span>Posts</span><strong>{number.format(rows.length)}</strong></div>
            {/* Reach isn't added up: the same person can see several posts. */}
            {shown.filter(([key]) => key !== 'reach').map(([key, label]) => {
              const values = rows.flatMap(({ result }) => result?.[key] ?? []);
              return <div className="stat-card" key={key}><span>{label}</span><strong>{values.length ? number.format(values.reduce((sum, value) => sum + value, 0)) : '–'}</strong></div>;
            })}
          </div>
          {/* Roles are spelled out because the phone layout’s CSS would otherwise hide the table from screen readers. */}
          <div className="results-table" role="region" aria-labelledby="post-results" tabIndex={0}>
            <table role="table">
              <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Post</th>{shown.map(([key, label]) => <th key={key} scope="col" role="columnheader">{label}</th>)}</tr></thead>
              <tbody role="rowgroup">{rows.map((row) => {
                const title = row.excerpt || 'Post without text';
                return (
                  <tr key={row.id} role="row">
                    <th scope="row" role="rowheader">
                      {row.permalink ? <a href={row.permalink} target="_blank" rel="noreferrer">{title}</a> : title}
                      <small>{row.channel.name} · {networks[row.channel.provider]}{formats[row.format]}{row.startedAt && <> · <time dateTime={row.startedAt.toISOString()}>{date.format(row.startedAt)}</time></>}</small>
                      {!row.result && <small>Not checked yet. Press Refresh results to check it.</small>}
                      {row.result?.error && <small>{row.format === 'story' ? 'Results of a Story are only available while it is showing.' : row.result.error}</small>}
                    </th>
                    {shown.map(([key, label]) => <td key={key} role="cell" data-label={label}>{row.result?.[key] == null ? '–' : number.format(row.result[key])}</td>)}
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
          <p className="muted-line results-note">
            {checked.length > 0 && <>Last updated {date.format(Math.max(...checked))}. </>}
            A dash means the network didn’t give that number.{rows.length === 100 && ' Showing the 100 newest posts.'}
          </p>
        </>
      ) : <p>No Facebook or Instagram posts were published in this period.</p>}
      {canRefresh && rows.length > 0 && (
        <form action={refreshResultsAction}>
          <input type="hidden" name="workspace" value={workspace} />
          <input type="hidden" name="days" value={days} />
          <button type="submit">Refresh results</button>
        </form>
      )}
    </section>
  );
}
