'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { haptic, isNativeApp, nativePhoto } from '../../../../lib/native';
import { saveComposerAction, saveSetAction, uploadMediaAction } from './composer-actions';
import { msg } from '../../../../lib/i18n';
import { useT } from '../../../../lib/i18n-client';

/** In the Android/iOS app: take a photo or pick one with the phone's own camera and photo picker. */
function NativePhotoButtons({ onPhoto }: { onPhoto: (file: File) => void }) {
  const t = useT();
  const [native, setNative] = useState(false);
  useEffect(() => setNative(isNativeApp()), []);
  if (!native) return null;
  const pick = async (source: 'CAMERA' | 'PHOTOS') => {
    const file = await nativePhoto(source);
    if (file) { haptic(); onPhoto(file); }
  };
  return (
    <>
      <button type="button" className="btn" onClick={() => void pick('CAMERA')}>{t('Take photo')}</button>
      <button type="button" className="btn" onClick={() => void pick('PHOTOS')}>{t('Photo library')}</button>
    </>
  );
}

export type ProviderInfo = {
  name: string; textLimit: number; imageCaptionLimit: number | null; maxImages: number; thread: boolean; splitsLongText?: boolean;
  requiresImage: boolean; requiresVideo: boolean; acceptsVideo: boolean; formats: ('reel' | 'story')[];
  /** Set when each post chooses who can see the video (YouTube). */
  defaultVisibility: Visibility | null;
};
type PostFormat = 'post' | 'reel' | 'story';
type Visibility = 'public' | 'unlisted' | 'private';
const visibilityNames: Record<Visibility, string> = {
  public: msg('Public: anyone can find and watch it'), unlisted: msg('Unlisted: anyone with the link can watch it'), private: msg('Private: only you and people you invite on YouTube'),
};
const visibilityWords: Record<Visibility, string> = { public: msg('public'), unlisted: msg('unlisted'), private: msg('private') };
const formatNames: Record<PostFormat, string> = { post: msg('Post'), reel: msg('Reel'), story: msg('Story') };
export type ComposerChannel = { id: string; name: string; provider: string; groupId: string | null };
export type ComposerMedia = { id: string; type: string; label: string | null; alt: string | null };
type ThreadItem = { content: string; delayMinutes: number };
type SetData = { channelIds: string[]; content: string; overrides: Record<string, string>; thread: ThreadItem[]; tagIds: string[]; repeatEveryDays: number | null };
export type ComposerInitial = SetData & { id?: string; revision?: number; mediaIds: string[]; scheduledAt?: string | null; formats?: Record<string, PostFormat | Visibility> };

const repeatOptions = [[null, msg('Does not repeat')], [1, msg('Every day')], [2, msg('Every 2 days')], [3, msg('Every 3 days')], [7, msg('Every week')], [14, msg('Every 2 weeks')], [30, msg('Every 30 days')]] as const;
/** Networks that show a title: it is taken from the first line of the text. */
const titleFromFirstLine: Record<string, string> = {
  pinterest: msg('The first line is the Pin title. Everything below it is the description.'),
  reddit: msg('The first line is the post title. Everything below it is the text.'),
};
/** Characters as the network counts them. X counts every web address as 23 and emoji as 2 (see xLength in packages/data). */
function textLength(provider: string, text: string) {
  if (provider !== 'x') return text.length;
  return text.split(/(https?:\/\/\S+|(?<![@\w.-])(?:[a-z0-9-]+\.)+[a-z]{2,}\b(?!@)(?:\/\S*)?)/i).reduce((total, piece, index) => total + (index % 2 ? 23
    : [...piece].reduce((sum, char) => {
      const code = char.codePointAt(0)!;
      return sum + (code <= 4351 || (code >= 8192 && code <= 8205) || (code >= 8208 && code <= 8223) || (code >= 8242 && code <= 8247) ? 1 : 2);
    }, 0)), 0);
}
/** YouTube's title and description are saved as one text: the title on the first line (see youtubeText in packages/data). */
function youtubeParts(text: string) {
  const [first = '', ...rest] = text.split('\n');
  if (first.trim().length > 100) return { title: `${first.trim().slice(0, 99).trimEnd()}…`, description: text.trim() };
  return { title: first, description: rest.join('\n') };
}
const marks: Record<string, string> = { facebook: 'f', instagram: 'ig', linkedin: 'in', youtube: '▶', x: 'X', telegram: 'tg', discord: 'dc' };

function toLocalInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function Composer({ workspace, channels, groups, providers, media: initialMedia, tags, signatures, sets, initial, canApprove, timeZone }: {
  workspace: string; channels: ComposerChannel[]; groups: { id: string; name: string }[]; providers: Record<string, ProviderInfo>;
  media: ComposerMedia[]; tags: { id: string; name: string; color: string }[]; signatures: { id: string; name: string; content: string; isDefault: boolean }[];
  sets: { id: string; name: string; data: SetData }[]; initial: ComposerInitial; canApprove: boolean; timeZone: string;
}) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [selected, setSelected] = useState<string[]>(initial.channelIds);
  const [group, setGroup] = useState('');
  const [content, setContent] = useState(initial.content);
  const [overrides, setOverrides] = useState<Record<string, string>>(initial.overrides);
  const [formats, setFormats] = useState<Record<string, PostFormat | Visibility>>(initial.formats ?? {});
  const [tab, setTab] = useState<string>('global');
  const [thread, setThread] = useState<ThreadItem[]>(initial.thread);
  const [mediaIds, setMediaIds] = useState<string[]>(initial.mediaIds);
  const [library, setLibrary] = useState<ComposerMedia[]>(initialMedia);
  const [picking, setPicking] = useState(false);
  const [tagIds, setTagIds] = useState<string[]>(initial.tagIds);
  const [repeat, setRepeat] = useState<number | null>(initial.repeatEveryDays);
  const [when, setWhen] = useState(initial.scheduledAt ? toLocalInput(new Date(initial.scheduledAt)) : toLocalInput(new Date(Date.now() + 60 * 60_000)));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** Set once someone tries to post, so a new, empty post doesn't open with a list of complaints. */
  const [tried, setTried] = useState(false);

  const chosen = channels.filter(({ id }) => selected.includes(id));
  const visibleChannels = group ? channels.filter(({ groupId }) => groupId === group) : channels;
  const mediaTypes = mediaIds.map((id) => library.find((item) => item.id === id)?.type ?? '');
  const firstType = mediaTypes[0] ?? '';

  const checks = useMemo(() => chosen.map((channel) => {
    const info = providers[channel.provider];
    const text = (overrides[channel.id] ?? content).trim();
    const hasImage = firstType.startsWith('image/');
    const hasVideo = firstType.startsWith('video/');
    const limit = info ? (hasImage || hasVideo ? info.imageCaptionLimit : info.textLimit) : null;
    const issues: string[] = [];
    const format = formats[channel.id] ?? 'post';
    if (!info) issues.push(t('connector unavailable'));
    else {
      if (format === 'reel' && !hasVideo) issues.push(t('a Reel needs an MP4 video first'));
      if (format === 'story' && !hasImage && !hasVideo) issues.push(t('a Story needs a photo or video'));
      if (info.requiresImage && !hasImage && !(info.acceptsVideo && hasVideo)) issues.push(info.acceptsVideo ? t('needs an image or video') : t('needs an image'));
      if (info.requiresVideo && !hasVideo) issues.push(t('needs an MP4 video'));
      if (hasVideo && !info.acceptsVideo) issues.push(t('no video support'));
      if (limit === null) issues.push(t('text-only in this connector'));
      if (!text) issues.push(t('empty text'));
      else if (channel.provider === 'youtube' && !(overrides[channel.id] ?? content).split('\n')[0]!.trim()) issues.push(t('add a video title'));
    }
    const notes: string[] = [];
    if (hasVideo && mediaIds.length > 1 && ['x', 'linkedin'].includes(channel.provider)) notes.push(t('publishes only the video'));
    else if (info && mediaIds.length > info.maxImages) notes.push(info.maxImages === 1 ? t('publishes the first file') : t('publishes the first {count} files', { count: info.maxImages }));
    if (info && thread.length && !info.thread) notes.push(t('thread items are skipped'));
    if (format === 'story') notes.push(t('posted as a Story: only the first photo or video, and the text isn\'t shown'));
    if (format === 'reel') notes.push(t('posted as a Reel'));
    const length = textLength(channel.provider, text);
    const long = limit !== null && length > limit;
    if (long && info?.splitsLongText) notes.push(t('over {limit}: posts in full if the account has X Premium, otherwise as a numbered thread', { limit }));
    return { channel, info, length, limit, over: long && !info?.splitsLongText, issues, notes };
  }), [chosen, providers, overrides, formats, content, firstType, mediaIds.length, thread.length]);
  /** What still stops this post from going out, in words shown next to the buttons. */
  const problems = [
    ...(selected.length ? [] : [t('Choose at least one channel at the top of this page.')]),
    ...(chosen.length || content.trim() ? [] : [t('Write the post text.')]),
    ...checks.flatMap(({ channel, length, limit, over, issues }) => [
      ...issues.map((issue) => `${channel.name}: ${issue}.`),
      ...(over ? [t('{name}: the text is too long by {count} characters.', { name: channel.name, count: length - limit! })] : []),
    ]),
  ];

  /** The visibility shown on screen, which is also what gets saved. */
  function visibilityOf(channel: ComposerChannel): Visibility | null {
    const value = formats[channel.id];
    return value && Object.hasOwn(visibilityNames, value) ? value as Visibility : providers[channel.provider]?.defaultVisibility ?? null;
  }
  function toggle(id: string) {
    setSelected((list) => list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
    // Deselecting the channel whose tab is open returns to the shared text instead of a hidden tab.
    if (tab === id && selected.includes(id)) setTab('global');
  }
  function insertSignature(id: string) {
    const signature = signatures.find((item) => item.id === id);
    if (!signature) return;
    if (activeChannel) {
      setOverrides((all) => ({ ...all, [activeChannel.id]: `${(all[activeChannel.id] ?? content).trimEnd()}\n\n${signature.content}` }));
    } else setContent((text) => `${text.trimEnd()}\n\n${signature.content}`);
  }
  function applySet(id: string) {
    const preset = sets.find((item) => item.id === id);
    if (!preset) return;
    setSelected(preset.data.channelIds.filter((cid) => channels.some(({ id: known }) => known === cid)));
    setContent(preset.data.content); setOverrides(preset.data.overrides ?? {}); setThread(preset.data.thread ?? []);
    setTagIds(preset.data.tagIds ?? []); setRepeat(preset.data.repeatEveryDays ?? null);
    setNotice(t('Loaded set “{name}”.', { name: preset.name }));
  }
  async function upload(file: File) {
    setError(null);
    const form = new FormData();
    form.set('file', file);
    const result = await uploadMediaAction(workspace, form);
    if (!result.ok) { setError(result.error); return; }
    setLibrary((list) => [{ ...result.value, alt: null }, ...list]);
    setMediaIds((ids) => [...ids, result.value.id].slice(0, 10));
  }
  function submit(intent: 'draft' | 'review' | 'schedule' | 'next' | 'now') {
    setError(null); setNotice(null);
    if (intent !== 'draft' && problems.length) { setTried(true); return; }
    const visibility = Object.fromEntries(chosen.flatMap((channel) => {
      const value = visibilityOf(channel);
      return value ? [[channel.id, value]] : [];
    }));
    start(async () => {
      const result = await saveComposerAction(workspace, {
        postId: initial.id, revision: initial.revision, channelIds: selected, content, overrides, formats: { ...formats, ...visibility }, thread, mediaIds, tagIds,
        repeatEveryDays: repeat, intent, scheduledAt: intent === 'schedule' ? new Date(when).toISOString() : undefined,
      });
      if (!result.ok) { setError(result.error); return; }
      router.push(`/app/${workspace}/${intent === 'draft' || intent === 'review' ? 'posts' : 'calendar'}?status=${result.value.state.toLowerCase()}`);
      router.refresh();
    });
  }
  function saveAsSet() {
    const name = window.prompt(t('Name this set (channels, text, thread, tags and repeat are saved):'));
    if (!name) return;
    start(async () => {
      const result = await saveSetAction(workspace, name, { channelIds: selected, content, overrides, thread, tagIds, repeatEveryDays: repeat });
      if (result.ok) setNotice(t('Saved set “{name}”.', { name })); else setError(result.error);
    });
  }

  // A channel tab only exists while that channel is selected; otherwise fall back to the shared text.
  const activeChannel = chosen.find(({ id }) => id === tab);
  const customizing = !!activeChannel && overrides[activeChannel.id] !== undefined;
  const ownText = chosen.filter(({ id }) => overrides[id] !== undefined);
  const editorValue = customizing ? overrides[activeChannel!.id]! : content;
  /** YouTube's own fields: shown for every selected YouTube channel, on the shared tab and on the channel's tab. */
  const titled = chosen.filter(({ id, provider }) => provider === 'youtube' && (!activeChannel || activeChannel.id === id));
  function setYouTube(id: string, change: Partial<{ title: string; description: string }>) {
    setOverrides((all) => {
      const next = { ...youtubeParts(all[id] ?? content), ...change };
      return { ...all, [id]: next.description ? `${next.title}\n${next.description}` : next.title };
    });
  }
  const previewChannels = tab === 'global' ? chosen : chosen.filter(({ id }) => id === tab);

  return (
    <div className="composer">
      <div className="composer-main">
        {sets.length > 0 && !initial.id && (<div className="composer-row">
            <label className="field-label" htmlFor="set-picker">{t('Start from a set')}</label>
            <select id="set-picker" defaultValue="" onChange={(event) => applySet(event.target.value)}>
              <option value="">{t('Choose a saved set…')}</option>
              {sets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </div>)}

        <section className="composer-card" aria-labelledby="channels-heading">
          <div className="composer-card-head">
            <h2 id="channels-heading">{t('Channels')}</h2>
            <div className="composer-inline">
              {groups.length > 0 && (<select aria-label={t('Filter by client group')} value={group} onChange={(event) => setGroup(event.target.value)}>
                  <option value="">{t('All client groups')}</option>
                  {groups.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>)}
              <button type="button" className="btn" onClick={() => setSelected(visibleChannels.map(({ id }) => id))}>{t('Select all')}</button>
              {selected.length > 0 && <button type="button" className="btn" onClick={() => setSelected([])}>{t('Clear')}</button>}
            </div>
          </div>
          {channels.length ? (<div className="channel-picker" role="group" aria-label={t('Channels to publish to')}>
              {visibleChannels.map((channel) => (
                <button key={channel.id} type="button" className="channel-pick" aria-pressed={selected.includes(channel.id)} onClick={() => toggle(channel.id)} title={channel.name}>
                  <span className="channel-avatar" data-provider={channel.provider} aria-hidden="true">{channel.name.slice(0, 1)}<small>{marks[channel.provider] ?? ''}</small></span>
                  <span>{channel.name}</span>
                </button>
              ))}
            </div>) : <p className="muted-line">{t('Connect a channel first under Channels.')}</p>}
          {chosen.map((channel) => {
            const value = visibilityOf(channel);
            return value && (
              <div key={channel.id} className="composer-row">
                <label className="field-label" htmlFor={`visibility-${channel.id}`}>{t('Who can watch on {name}', { name: channel.name })}</label>
                <select id={`visibility-${channel.id}`} value={value} onChange={(event) => {
                  const next = event.target.value as Visibility;
                  setFormats((all) => ({ ...all, [channel.id]: next }));
                }}>
                  {Object.entries(visibilityNames).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
                </select>
              </div>
            );
          })}
        </section>

        <section className="composer-card" aria-labelledby="content-heading">
          <div className="composer-card-head">
            <h2 id="content-heading">{t('Content')}</h2>
            <div className="composer-inline">
              {signatures.length > 0 && (<select aria-label={t('Insert signature')} value="" onChange={(event) => insertSignature(event.target.value)}>
                  <option value="">{t('Insert signature…')}</option>
                  {signatures.map((item) => <option key={item.id} value={item.id}>{item.name}{item.isDefault ? ` ${t('(default)')}` : ''}</option>)}
                </select>)}
            </div>
          </div>
          <div className="composer-tabs" role="tablist" aria-label={t('Edit text for')}>
            <button type="button" role="tab" aria-selected={tab === 'global'} onClick={() => setTab('global')}>{t('All channels')}</button>
            {chosen.map((channel) => (
              <button key={channel.id} type="button" role="tab" aria-selected={tab === channel.id} onClick={() => setTab(channel.id)}>
                {channel.name}{overrides[channel.id] !== undefined ? ' •' : ''}
              </button>
            ))}
          </div>
          {activeChannel && (<p className="composer-hint">
              {overrides[activeChannel.id] === undefined
                ? <>{t('Type here to write a caption only for {name}. Your other channels keep theirs.', { name: activeChannel.name })}</>
                : <>{t('This caption is only for {name}.', { name: activeChannel.name })} <button type="button" className="link-button" onClick={() => {
                    if (window.confirm(t('Discard the custom text and use the shared text again?'))) {
                      setOverrides((all) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== activeChannel.id)));
                    }
                  }}>{t('Back to shared text')}</button></>}
              {titleFromFirstLine[activeChannel.provider] && ` ${titleFromFirstLine[activeChannel.provider]}`}
            </p>)}
          {!activeChannel && chosen.length > 0 && (<p className="composer-hint">
              {t('This text goes to every selected channel. For a different caption or description on one channel, open its tab above and type there.')}
              {ownText.length > 0 && ` ${ownText.length > 1 ? t('Not used for {list}, which have their own text.', { list: ownText.map(({ name }) => name).join(', ') }) : t('Not used for {list}, which has its own text.', { list: ownText[0]!.name })}`}
            </p>)}
          {activeChannel && (providers[activeChannel.provider]?.formats.length ?? 0) > 0 && (<div className="composer-inline">
              <label className="field-label" htmlFor="post-format">{t('Post to {name} as', { name: activeChannel.name })}</label>
              <select id="post-format" value={formats[activeChannel.id] ?? 'post'} onChange={(event) => {
                const value = event.target.value as PostFormat;
                setFormats((all) => value === 'post'
                  ? Object.fromEntries(Object.entries(all).filter(([id]) => id !== activeChannel.id))
                  : { ...all, [activeChannel.id]: value });
              }}>
                {(['post', ...providers[activeChannel.provider]!.formats] as PostFormat[]).map((value) => <option key={value} value={value}>{t(formatNames[value])}</option>)}
              </select>
            </div>)}
          {!activeChannel && chosen.some(({ provider }) => (providers[provider]?.formats.length ?? 0) > 0) && (<p className="composer-hint">{t('To post as a Reel or Story, open that channel\'s tab above.')}</p>)}
          {activeChannel?.provider !== 'youtube' && <label className="sr-only" htmlFor="composer-text">{t('Post text')}</label>}
          {activeChannel?.provider !== 'youtube' && <textarea
            id="composer-text" rows={9} value={editorValue} maxLength={10_000}
            onChange={(event) => {
              const value = event.target.value;
              // Typing in a channel's tab gives that channel its own text; the shared text stays as it was.
              if (activeChannel) setOverrides((all) => ({ ...all, [activeChannel.id]: value }));
              else setContent(value);
            }}
            placeholder={t('What do you want to share?')}
          />}
          {titled.map((channel) => {
            const { title, description } = youtubeParts(overrides[channel.id] ?? content);
            return (
              <fieldset key={channel.id} className="composer-youtube">
                <legend>{t('YouTube: {name}', { name: channel.name })}</legend>
                <label className="field-label" htmlFor={`title-${channel.id}`}>{t('Video title')} <span className="muted-line">{title.length}/100</span></label>
                <input id={`title-${channel.id}`} type="text" value={title} maxLength={100} placeholder={t('Name your video')}
                  onChange={(event) => setYouTube(channel.id, { title: event.target.value })} />
                <label className="field-label" htmlFor={`description-${channel.id}`}>{t('Video description')}</label>
                <textarea id={`description-${channel.id}`} rows={6} value={description} maxLength={4899} placeholder={t('Tell viewers about your video')}
                  onChange={(event) => setYouTube(channel.id, { description: event.target.value })} />
              </fieldset>
            );
          })}
          <ul className="counter-list" aria-label={t('Character counts')}>
            {checks.map(({ channel, length, limit, over, issues, notes }) => (
              <li key={channel.id} className={over || issues.length ? 'bad' : ''}>
                <strong>{channel.name}</strong> {limit !== null ? `${length}/${limit}` : ''}
                {issues.length > 0 && ` · ${issues.join(', ')}`}{notes.length > 0 && ` · ${notes.join(', ')}`}
                {over && ` ${t('· too long by {value}: open the {name} tab above the text box to write a shorter version just for it', { value: length - limit!, name: channel.name })}`}
              </li>
            ))}
          </ul>
        </section>

        <section className="composer-card" aria-labelledby="media-heading">
          <div className="composer-card-head">
            <h2 id="media-heading">{t('Media')}</h2>
            <div className="composer-inline">
              <button type="button" className="btn" onClick={() => setPicking((open) => !open)}>{picking ? t('Close library') : t('Add from library')}</button>
              <NativePhotoButtons onPhoto={(file) => start(() => upload(file))} />
              <label className="btn">
                {t('Upload')}
                <input type="file" accept="image/png,image/jpeg,video/mp4" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) start(() => upload(file)); event.target.value = ''; }} />
              </label>
            </div>
          </div>
          {mediaIds.length > 0 ? (<ol className="media-strip">
              {mediaIds.map((id, index) => {
                const item = library.find((entry) => entry.id === id);
                return (
                  <li key={id}>
                    {item?.type.startsWith('video/') ? <video src={`/app/${workspace}/media/${id}`} muted /> : <img src={`/app/${workspace}/media/${id}`} alt={item?.alt ?? ''} />}
                    <div>
                      {index > 0 && <button type="button" aria-label={t('Move earlier')} onClick={() => setMediaIds((ids) => { const next = [...ids]; [next[index - 1], next[index]] = [next[index]!, next[index - 1]!]; return next; })}>←</button>}
                      <button type="button" aria-label={t('Remove')} onClick={() => setMediaIds((ids) => ids.filter((value) => value !== id))}>✕</button>
                    </div>
                  </li>
                );
              })}
            </ol>) : <p className="muted-line">{t('No media attached. PNG or JPEG up to 2 MiB, MP4 up to 20 MiB.')}</p>}
          {picking && (<div className="media-grid compact">
              {library.length ? library.map((item) => (
                <button key={item.id} type="button" className="media-tile" aria-pressed={mediaIds.includes(item.id)}
                  onClick={() => setMediaIds((ids) => ids.includes(item.id) ? ids.filter((value) => value !== item.id) : [...ids, item.id].slice(0, 10))}>
                  {item.type.startsWith('video/') ? <video src={`/app/${workspace}/media/${item.id}`} muted /> : <img src={`/app/${workspace}/media/${item.id}`} alt={item.alt ?? ''} />}
                  <span>{item.label ?? item.type}</span>
                </button>
              )) : <p className="muted-line">{t('The library is empty. Upload a file above.')}</p>}
            </div>)}
        </section>

        <section className="composer-card" aria-labelledby="thread-heading">
          <div className="composer-card-head">
            <h2 id="thread-heading">{t('Thread and follow-up comments')}</h2>
            <button type="button" className="btn" onClick={() => setThread((items) => [...items, { content: '', delayMinutes: 5 }])} disabled={thread.length >= 25}>{t('+ Add thread item')}</button>
          </div>
          <p className="muted-line">{t('Published as replies under the main post on channels that support it (Facebook comments, X threads, Telegram and Discord replies).')}</p>
          {thread.map((item, index) => (
            <div key={index} className="thread-item">
              <label className="field-label" htmlFor={`thread-${index}`}>{t('Item {value}', { value: index + 1 })}</label>
              <textarea id={`thread-${index}`} rows={3} value={item.content} maxLength={4096}
                onChange={(event) => setThread((items) => items.map((entry, i) => i === index ? { ...entry, content: event.target.value } : entry))} />
              <div className="composer-inline">
                <label className="field-label" htmlFor={`delay-${index}`}>{t('Wait')}</label>
                <input id={`delay-${index}`} type="number" min={0} max={10080} value={item.delayMinutes} style={{ width: '6rem' }}
                  onChange={(event) => setThread((items) => items.map((entry, i) => i === index ? { ...entry, delayMinutes: Math.max(0, Math.min(10080, Number(event.target.value) || 0)) } : entry))} />
                <span className="muted-line">{t('minutes after the previous item')}</span>
                <button type="button" className="btn" onClick={() => setThread((items) => items.filter((_, i) => i !== index))}>{t('Remove')}</button>
              </div>
            </div>
          ))}
        </section>

        <section className="composer-card" aria-labelledby="options-heading">
          <h2 id="options-heading">{t('Options')}</h2>
          <div className="composer-options">
            <div>
              <span className="field-label">{t('Tags')}</span>
              <div className="tag-picker">
                {tags.length ? tags.map((tag) => (
                  <button key={tag.id} type="button" className="chip" aria-pressed={tagIds.includes(tag.id)} style={{ ['--tag' as string]: tag.color }}
                    onClick={() => setTagIds((ids) => ids.includes(tag.id) ? ids.filter((id) => id !== tag.id) : [...ids, tag.id])}>{tag.name}</button>
                )) : <span className="muted-line">{t('Create tags in Settings → Content.')}</span>}
              </div>
            </div>
            <div>
              <label className="field-label" htmlFor="repeat">{t('Repeat')}</label>
              <select id="repeat" value={repeat ?? ''} onChange={(event) => setRepeat(event.target.value ? Number(event.target.value) : null)}>
                {repeatOptions.map(([value, label]) => <option key={label} value={value ?? ''}>{label}</option>)}
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="when">{t('Date and time')}</label>
              <input id="when" type="datetime-local" value={when} onChange={(event) => setWhen(event.target.value)} />
              <span className="muted-line">{t('Your browser\'s time; the calendar shows {timeZone}.', { timeZone })}</span>
            </div>
          </div>
        </section>

        {error && <p role="alert" className="composer-error">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <div className="composer-actions">
          {tried && problems.length > 0 && (<div role="alert" className="composer-error composer-problems">
              <strong>{t('Before this can be posted:')}</strong>
              <ul>{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>
            </div>)}
          <button type="button" className="btn" disabled={pending} onClick={() => submit('draft')}>{t('Save draft')}</button>
          <button type="button" className="btn" disabled={pending} onClick={saveAsSet}>{t('Save as set')}</button>
          <span className="spacer" />
          {canApprove ? <>
            {/* Puts the post in review without approving it, e.g. to send a client review link from the posts list. */}
            <button type="button" className="btn" disabled={pending} onClick={() => submit('review')}>{t('Submit for approval')}</button>
            <button type="button" className="btn" disabled={pending} onClick={() => submit('next')}>{t('Next free slot')}</button>
            <button type="button" className="btn" disabled={pending} onClick={() => submit('now')}>{t('Post now')}</button>
            <button type="button" className="btn btn-primary" disabled={pending} onClick={() => submit('schedule')}>
              {pending ? t('Saving…') : t('Schedule')}
            </button>
          </> : (<button type="button" className="btn btn-primary" disabled={pending} onClick={() => submit('review')}>
              {pending ? t('Saving…') : t('Submit for approval')}
            </button>)}
        </div>
        {canApprove && <p className="muted-line">{t('Schedule, Next free slot and Post now approve this version for you. Submit for approval keeps it in review, for example to send a client review link from Posts. Editors without approval rights submit for review instead.')}</p>}
      </div>

      <aside className="composer-preview" aria-label={t('Preview')}>
        <h2>{t('Preview')}</h2>
        {previewChannels.length ? previewChannels.map((channel) => {
          const text = overrides[channel.id] ?? content;
          const info = providers[channel.provider];
          const shown = mediaIds.slice(0, info?.maxImages ?? 1);
          return (
            <article key={channel.id} className="preview-card" data-provider={channel.provider}>
              <header>
                <span className="channel-avatar" data-provider={channel.provider} aria-hidden="true">{channel.name.slice(0, 1)}</span>
                <div><strong>{channel.name}</strong><span>{t('{name} · now{value}', { name: info?.name ?? channel.provider, value: visibilityOf(channel) ? ` · ${t(visibilityWords[visibilityOf(channel)!])}` : '' })}</span></div>
              </header>
              {channel.provider === 'youtube' && text.trim() ? <>
                <strong>{youtubeParts(text).title || t('No title yet')}</strong>
                <p className="post-content">{youtubeParts(text).description}</p>
              </> : <p className="post-content">{text || <span className="muted-line">{t('Nothing written yet.')}</span>}</p>}
              {shown.length > 0 && (<div className={`preview-media n${Math.min(shown.length, 4)}`}>
                  {shown.slice(0, 4).map((id) => {
                    const item = library.find((entry) => entry.id === id);
                    return item?.type.startsWith('video/') ? <video key={id} src={`/app/${workspace}/media/${id}`} muted /> : <img key={id} src={`/app/${workspace}/media/${id}`} alt={item?.alt ?? ''} />;
                  })}
                </div>)}
              {info?.thread && thread.filter(({ content: c }) => c.trim()).map((item, index) => (
                <div key={index} className="preview-reply">
                  <span className="muted-line">{t('↳ after {delayMinutes} min', { delayMinutes: item.delayMinutes })}</span>
                  <p className="post-content">{item.content}</p>
                </div>
              ))}
            </article>
          );
        }) : <p className="muted-line">{t('Choose channels to see how the post will look.')}</p>}
      </aside>
    </div>
  );
}
