import { canManageTeam, listChannelSettings, postingDays } from '@cadencedesk/data';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMembership, requireUser } from '../../../../../lib/require-user';
import { addSlotAction, assignGroupAction, createGroupAction, removeSlotAction } from './actions';
import { msg } from '../../../../../lib/i18n';
import { getT } from '../../../../../lib/i18n-server';

const messages: Record<string, string> = {
  'group-created': msg('Client group created.'),
  'group-assigned': msg('Channel group saved.'),
  'slot-added': msg('Posting slot saved.'),
  'slot-removed': msg('Posting slot removed.'),
  invalid: msg('Check your selection and workspace permissions.'),
};

function slotTime(minute: number) {
  return [Math.floor(minute / 60), minute % 60].map((part) => String(part).padStart(2, '0')).join(':');
}

export default async function ChannelOrganization({ params, searchParams }: {
  params: Promise<{ workspace: string }>; searchParams: Promise<{ status?: string }>;
}) {
  const t = await getT();
  const user = await requireUser();
  const [{ workspace }, { status }] = await Promise.all([params, searchParams]);
  const [membership, settings] = await Promise.all([getMembership(user.id, workspace), listChannelSettings(user.id, workspace)]);
  if (!membership || !settings) notFound();
  const canManage = canManageTeam(membership.role);
  return (
    <>
      <Link href={`/app/${workspace}/channels`}>{t('Back to channels')}</Link>
      <h1>{t('Channel groups and posting slots')}</h1>
      <p>{t('Posting slots use {timeZone}.', { timeZone: settings.timeZone })}{canManage && <> <Link href={`/app/${workspace}/settings#time-zone`}>{t('Change time zone')}</Link></>}</p>
      {status && Object.hasOwn(messages, status) && <p role="status">{t(messages[status]!)}</p>}
      {canManage && (<form action={createGroupAction} className="identity-form">
          <input type="hidden" name="workspace" value={workspace} />
          <label htmlFor="group-name">{t('Client group name')}</label>
          <input id="group-name" name="name" maxLength={80} required />
          <button type="submit">{t('Create group')}</button>
        </form>)}
      {settings.clientGroups.length > 0 && (<section aria-label={t('Client groups')}>
          <h2>{t('Client groups')}</h2>
          <ul className="workspaces-list">{settings.clientGroups.map((group) => <li key={group.id}>{group.name}</li>)}</ul>
        </section>)}
      {settings.channels.length ? <ul className="post-list">{settings.channels.map((channel) => (
        <li key={channel.id}>
          <article>
            <h2>{channel.name}</h2>
            {canManage ? (<form action={assignGroupAction} className="identity-form">
                <input type="hidden" name="workspace" value={workspace} />
                <input type="hidden" name="channelId" value={channel.id} />
                <label htmlFor={`group-${channel.id}`}>{t('Client group')}</label>
                <select id={`group-${channel.id}`} name="groupId" defaultValue={channel.clientGroupId ?? ''}>
                  <option value="">{t('Ungrouped')}</option>
                  {settings.clientGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
                </select>
                <button type="submit">{t('Save group')}</button>
              </form>) : <p>{settings.clientGroups.find(({ id }) => id === channel.clientGroupId)?.name ?? t('Ungrouped')}</p>}
            <ul className="workspaces-list">{channel.postingSlots.map((slot) => (
              <li key={slot.id}>
                <span>{t(postingDays[slot.weekday - 1] ?? '')} {slotTime(slot.minute)}</span>
                {canManage && (<form action={removeSlotAction}>
                    <input type="hidden" name="workspace" value={workspace} />
                    <input type="hidden" name="slotId" value={slot.id} />
                    <button type="submit" aria-label={t('Remove {postingDay} {slotTime} slot', { postingDay: t(postingDays[slot.weekday - 1] ?? ''), slotTime: slotTime(slot.minute) })}>{t('Remove')}</button>
                  </form>)}
              </li>
            ))}</ul>
            {canManage && (<form action={addSlotAction} className="identity-form">
                <input type="hidden" name="workspace" value={workspace} />
                <input type="hidden" name="channelId" value={channel.id} />
                <label htmlFor={`day-${channel.id}`}>{t('Day of week')}</label>
                <select id={`day-${channel.id}`} name="weekday" defaultValue="1">
                  {postingDays.map((day, index) => <option key={day} value={index + 1}>{t(day)}</option>)}
                </select>
                <label htmlFor={`time-${channel.id}`}>{t('Local time')}</label>
                <input id={`time-${channel.id}`} type="time" name="time" required />
                <button type="submit">{t('Add posting slot')}</button>
              </form>)}
          </article>
        </li>
      ))}</ul> : <p>{t('Connect a channel to set its posting slots.')}</p>}
    </>
  );
}
