import { canWritePosts, listMedia } from '@cadencedesk/data';
import { notFound } from 'next/navigation';
import { getMembership, requireUser } from '../../../../lib/require-user';
import { SubmitButton } from '../../../login/submit-button';
import { archiveMediaFormAction, updateMediaFormAction, uploadMediaFormAction } from './actions';
import { msg } from '../../../../lib/i18n';
import { getT } from '../../../../lib/i18n-server';

const messages: Record<string, string> = {
  uploaded: msg('Upload complete.'), saved: msg('Media details saved.'),
  archived: msg('Removed from the library. Posts that already use these files are not affected.'),
  upload: msg('Upload failed. Use PNG or JPEG up to 2 MiB, or MP4 up to 20 MiB.'), invalid: msg('Choose at least one file.'),
  unavailable: msg('You do not have access to change the media library.'),
};

function size(bytes: number) {
  return bytes > 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

export default async function MediaLibrary({ params, searchParams }: {
  params: Promise<{ workspace: string }>; searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const t = await getT();
  const user = await requireUser();
  const [{ workspace }, { status, q }] = await Promise.all([params, searchParams]);
  const membership = await getMembership(user.id, workspace);
  if (!membership) notFound();
  const search = q?.trim().slice(0, 80) || undefined;
  const media = await listMedia(user.id, workspace, search);
  const canEdit = canWritePosts(membership.role);
  const base = `/app/${workspace}`;
  return (
    <>
      <header className="page-header">
        <div>
          <h1>{t('Media library')}</h1>
          <p>{t('Images and videos for your posts. Add alt text so screen-reader users know what an image shows.')}</p>
        </div>
      </header>
      {status && Object.hasOwn(messages, status) && <p role="status">{t(messages[status]!)}</p>}
      <div className="media-toolbar">
        <form method="get" className="calendar-filter">
          <label htmlFor="q" className="sr-only">{t('Search media')}</label>
          <input id="q" name="q" type="search" placeholder={t('Search by name or alt text')} defaultValue={search} />
          <button type="submit">{t('Search')}</button>
        </form>
        {canEdit && (<form action={uploadMediaFormAction} className="calendar-filter">
            <input type="hidden" name="workspace" value={workspace} />
            <label htmlFor="files" className="sr-only">{t('Files to upload')}</label>
            <input id="files" name="files" type="file" multiple accept="image/png,image/jpeg,video/mp4" required />
            <SubmitButton className="primary" pending={t('Uploading…')}>{t('Upload')}</SubmitButton>
          </form>)}
      </div>
      {media.length ? (<form action={archiveMediaFormAction} id="archive-form">
          <input type="hidden" name="workspace" value={workspace} />
          <ul className="media-grid">
            {media.map((item) => (
              <li key={item.id} className="media-card">
                <label className="media-select">
                  {canEdit && <input type="checkbox" name="id" value={item.id} form="archive-form" aria-label={t('Select {label}', { label: item.label ?? t('media') })} />}
                  {item.type.startsWith('video/')
                    ? <video src={`${base}/media/${item.id}`} muted controls preload="metadata" />
                    : <img src={`${base}/media/${item.id}`} alt={item.alt ?? ''} loading="lazy" />}
                </label>
                <p className="muted-line">{item.label ?? t('Untitled')} · {item.type.split('/')[1]?.toUpperCase()} · {size(item.size)}</p>
                {canEdit ? (<details>
                    <summary>{item.alt ? t('Edit details') : t('Add alt text')}</summary>
                    <div className="identity-form">
                      <label htmlFor={`label-${item.id}`}>{t('Name')}</label>
                      <input id={`label-${item.id}`} name="label" maxLength={120} defaultValue={item.label ?? ''} form={`edit-${item.id}`} />
                      <label htmlFor={`alt-${item.id}`}>{t('Alt text')}</label>
                      <textarea id={`alt-${item.id}`} name="alt" rows={3} maxLength={1000} defaultValue={item.alt ?? ''} form={`edit-${item.id}`} />
                      <button type="submit" className="btn" form={`edit-${item.id}`}>{t('Save')}</button>
                    </div>
                  </details>) : item.alt && <p className="muted-line">{t('Alt: {alt}', { alt: item.alt })}</p>}
              </li>
            ))}
          </ul>
          {canEdit && <button type="submit" className="btn">{t('Remove selected from library')}</button>}
        </form>) : <section className="panel"><p>{search ? t('No media matches that search.') : t('No media yet. Upload images or videos to reuse them in posts.')}</p></section>}
      {canEdit && media.map((item) => (
        <form key={item.id} id={`edit-${item.id}`} action={updateMediaFormAction} hidden>
          <input type="hidden" name="workspace" value={workspace} />
          <input type="hidden" name="id" value={item.id} />
        </form>
      ))}
    </>
  );
}
