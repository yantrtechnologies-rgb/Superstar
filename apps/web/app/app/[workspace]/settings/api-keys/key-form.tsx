'use client';

import { apiScopes } from '@cadencedesk/contracts';
import { useActionState } from 'react';
import { createKeyAction } from './actions';
import { msg } from '../../../../../lib/i18n';
import { useT } from '../../../../../lib/i18n-client';

const descriptions = {
  'channels:read': msg('List workspace channels'),
  'posts:read': msg('Read posts and destination results'),
  'posts:write': msg('Create drafts and request review'),
  'posts:schedule': msg('Schedule approved posts and cancel pending destinations'),
};

export function KeyForm({ workspace }: { workspace: string }) {
  const t = useT();
  const [result, action, pending] = useActionState(createKeyAction, { token: '', message: '' });
  return (
    <form action={action} className="identity-form">
      <input type="hidden" name="workspace" value={workspace} />
      <label htmlFor="key-name">{t('Key name')}</label>
      <input id="key-name" name="name" maxLength={80} required />
      <label htmlFor="key-expiration">{t('Key expiration')}</label>
      <select id="key-expiration" name="days" defaultValue="30">
        <option value="7">{t('7 days')}</option>
        <option value="30">{t('30 days')}</option>
        <option value="90">{t('90 days')}</option>
      </select>
      <fieldset>
        <legend>{t('Access scopes')}</legend>
        {apiScopes.map((scope) => <label key={scope} className="channel-choice">
          <input type="checkbox" name="scope" value={scope} /> {t(descriptions[scope])}
        </label>)}
      </fieldset>
      <button type="submit" disabled={pending}>{pending ? t('Creating key…') : t('Create API key')}</button>
      {result.message && <p role="status">{result.message}</p>}
      {result.token && <div>
        <label htmlFor="key-secret">{t('New API key')}</label>
        <input id="key-secret" value={result.token} readOnly autoComplete="off" onFocus={(event) => event.target.select()} />
        <p>{t('Copy the key now. It is shown here once.')}</p>
      </div>}
    </form>
  );
}
