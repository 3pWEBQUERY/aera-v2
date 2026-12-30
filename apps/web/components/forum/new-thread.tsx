'use client';
import {
  ROUND_DAYS_MAX,
  THREAD_IMAGES_MAX,
  THREAD_TITLE_MAX,
  THREAD_TYPES,
  type ThreadType,
} from '@aera/core/forum';
import type { TextBlock } from '@aera/core/rich-text';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import { addDays, fromLocal, toLocal } from '@aera/core/time';
import { POLL_OPTION_MAX, POLL_OPTIONS_MAX } from '@aera/core/uploads';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { Forum, ForumThread } from '@/lib/community';
import { linkAddress } from '@/lib/files';
import { mediaPath } from '@/lib/images';
import { parsePrice } from '@/lib/money';
import { PriceField } from '../area/offer-editors';
import { inRange } from '../area/price-range';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { useUpload } from '../use-upload';
import { TYPE_ICONS } from './parts';
import { ForumText } from './text';
import { FlairField } from './flair';

type Problem = 'title' | 'media' | 'link' | 'poll' | 'post' | 'name' | 'round' | 'price';

const DAY = 24 * 3600_000;
/** Vorschlag: ab morgen Abend, bis in einer Woche. */
const firstTimes = (zone = 'UTC') => {
  const { day } = toLocal(new Date(), zone);
  return {
    start: { day: addDays(day, 1), time: '18:00' },
    end: { day: addDays(day, 7), time: '20:00' },
  };
};

/** Neues Thema (FO-3). Aus einem Beitrag macht nur der Creator eines (FO-16). */
export function NewThread({
  forum,
  home,
  needsName,
  posts,
  owner = null,
  onCreated,
  onCancel,
}: {
  forum: Forum;
  home: string;
  needsName: boolean;
  /** Eigene Beiträge; bei allen ausser dem Creator leer. */
  posts: { id: string; title: string }[];
  /** Nur der Creator eröffnet Fragerunden (FO-18). */
  owner?: { zone: string; currency: string } | null;
  /** Eingebettet auf der Pinnwand bleibt der Besucher auf derselben Seite. */
  onCreated?: (thread: ForumThread) => void;
  onCancel?: () => void;
}) {
  const t = useMessages();
  const f = t.forum;
  const r = f.round;
  const [type, setType] = useState<ThreadType>('text');
  const [announcement, setAnnouncement] = useState(false);
  const [title, setTitle] = useState('');
  const [blocks, setBlocks] = useState<TextBlock[]>([]);
  const [flair, setFlair] = useState<string | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [video, setVideo] = useState<{ id: string; name: string } | null>(null);
  const [link, setLink] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [multiple, setMultiple] = useState(false);
  const [postId, setPostId] = useState(posts[0]?.id ?? '');
  const [name, setName] = useState('');
  const [later, setLater] = useState(false);
  const [times, setTimes] = useState(() => firstTimes(owner?.zone));
  const [paid, setPaid] = useState(false);
  const [price, setPrice] = useState('');
  const [timeProblem, setTimeProblem] = useState<keyof typeof f.form.problems.round>('missing');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [sent, setSent] = useState<ForumThread | null>(null);
  const { run, pending, error } = useAction();
  const upload = useUpload('community', undefined, forum.id);

  const filled = options.map((option) => option.trim()).filter(Boolean);
  const target = `${home}/${forum.slug}`;
  const at = (moment: { day: string; time: string }) =>
    owner && moment.day && moment.time ? fromLocal(moment.day, moment.time, owner.zone).getTime() : null;
  /** Was am Zeitraum der Fragerunde nicht stimmt. */
  const wrongTimes = () => {
    const [start, end] = [later ? at(times.start) : Date.now(), at(times.end)];
    if (start === null || end === null) return 'missing';
    if (end <= Date.now()) return 'past';
    if (end <= start) return 'order';
    return end - start > ROUND_DAYS_MAX * DAY ? 'long' : null;
  };
  const find = (): Problem | null => {
    if (!title.trim()) return 'title';
    if (type === 'questions') {
      const wrong = wrongTimes();
      if (wrong) setTimeProblem(wrong);
      if (wrong) return 'round';
      if (paid && !inRange(parsePrice(price))) return 'price';
    }
    if (type === 'image' && !images.length) return 'media';
    if (type === 'video' && !video) return 'media';
    if (type === 'link' && !linkAddress(link)) return 'link';
    if (type === 'poll' && new Set(filled).size < Math.max(2, filled.length)) return 'poll';
    if (type === 'post' && !postId) return 'post';
    return needsName && !name.trim() ? 'name' : null;
  };
  function send(event: React.FormEvent) {
    event.preventDefault();
    if (upload.busy) return;
    const gap = find();
    setProblem(gap);
    if (gap) return document.getElementById(`thread-${gap}`)?.focus();
    void run('send', async () => {
      const made = await api<ForumThread>('POST', `/forums/${forum.id}/threads`, {
        type,
        title: title.trim(),
        ...(owner && announcement && { announcement: true }),
        blocks: type === 'post' ? undefined : blocks,
        flair_id: flair,
        author_name: needsName ? name.trim() : undefined,
        ...(type === 'image' && { media_ids: images }),
        ...(type === 'video' && { media_ids: [video!.id] }),
        ...(type === 'link' && { link_url: linkAddress(link) }),
        ...(type === 'poll' && { poll: { options: filled, multiple_choice: multiple } }),
        ...(type === 'post' && { post_id: postId }),
        ...(type === 'questions' && {
          round: {
            starts_at: later ? new Date(at(times.start)!).toISOString() : null,
            ends_at: new Date(at(times.end)!).toISOString(),
            prices: paid ? [{ currency: owner!.currency, amount_minor: parsePrice(price) }] : [],
          },
        }),
      });
      if (onCreated) onCreated(made);
      else if (made.status === 'pending') setSent(made);
      // Relativ, damit die Anmeldung gilt, egal unter welcher Adresse die Seite offen ist.
      else location.assign(`./${made.slug}`);
    });
  }
  async function add(files: File[]) {
    setProblem(null);
    if (type === 'video') {
      const [file] = files;
      if (!file || !upload.valid(file, 'video')) return;
      const media = await upload.upload(file, 'video');
      if (media) setVideo({ id: media.id, name: file.name });
      return;
    }
    let left = THREAD_IMAGES_MAX - images.length;
    for (const file of files) {
      if (left-- <= 0 || !upload.valid(file)) return;
      const media = await upload.upload(file);
      if (!media) return;
      setImages((list) => [...list, media.id]);
    }
  }
  const wrong = (field: Exclude<Problem, 'round' | 'price'>) => (
    <p className="err" id={`thread-${field}-error`} role="alert">
      {problem === field && f.form.problems[field]}
    </p>
  );
  const invalid = (field: Problem) => ({
    id: `thread-${field}`,
    'aria-invalid': problem === field,
    'aria-describedby': `thread-${field}-error`,
  });

  if (sent)
    return (
      <div className="offer" role="status">
        <Icon name="clock" />
        <h2>{f.form.waitsTitle}</h2>
        <p>{f.waits}</p>
        <a className="bbtn" href={target}>
          {f.form.back}
        </a>
      </div>
    );
  return (
    <form className="stack wide" noValidate onSubmit={send} onChange={() => setProblem(null)}>
      {forum.titles_public && !forum.read_public && <p className="sub">{f.form.titlesPublic}</p>}
      <div className="segments thread-types" role="group" aria-label={f.form.type}>
        {THREAD_TYPES.filter((key) =>
          key === 'post' ? posts.length > 0 : key === 'questions' ? owner !== null : true,
        ).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={type === key}
            onClick={() => {
              setType(key);
              setProblem(null);
            }}
          >
            <span>
              <Icon name={TYPE_ICONS[key]} size={16} /> {f.types[key]}
            </span>
          </button>
        ))}
      </div>
      <div className="field">
        <label htmlFor="thread-title">{f.form.title}</label>
        <input
          {...invalid('title')}
          maxLength={THREAD_TITLE_MAX}
          value={title}
          onChange={({ target }) => setTitle(target.value)}
        />
        {wrong('title')}
      </div>
      {(type === 'image' || type === 'video') && (
        <div className="field">
          <span id="thread-media-label">{f.types[type]}</span>
          <div className="thumbs">
            {type === 'image' &&
              images.map((id, i) => (
                <div key={id}>
                  <img src={mediaPath(id, 'thumbnail')} alt="" />
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={f.form.removeImage(i + 1)}
                    onClick={() => setImages(images.filter((other) => other !== id))}
                  >
                    <Icon name="close" size={16} />
                  </button>
                </div>
              ))}
          </div>
          {type === 'video' && video && <p>{video.name}</p>}
          <label className="btn file-btn">
            <Icon name="upload" size={18} />
            {upload.busy ? f.form.uploading(Math.round(upload.progress * 100)) : f.form.choose[type]}
            <input
              {...invalid('media')}
              className="vh"
              type="file"
              multiple={type === 'image'}
              accept={type === 'image' ? IMAGE_TYPES.join(',') : 'video/*'}
              onChange={({ target }) => {
                void add([...(target.files ?? [])]);
                target.value = '';
              }}
            />
          </label>
          <small>{f.form.mediaHint[type]}</small>
          {wrong('media')}
          <p className="err" role="alert">
            {upload.error}
          </p>
        </div>
      )}
      {type === 'link' && (
        <div className="field">
          <label htmlFor="thread-link">{f.form.link}</label>
          <input
            {...invalid('link')}
            type="url"
            inputMode="url"
            autoComplete="off"
            maxLength={2000}
            value={link}
            onChange={({ target }) => setLink(target.value)}
          />
          {wrong('link')}
        </div>
      )}
      {type === 'poll' && (
        <fieldset className="poll-edit" aria-describedby="thread-poll-error">
          <legend>{f.form.options}</legend>
          {options.map((option, i) => (
            <input
              key={i}
              id={i ? undefined : 'thread-poll'}
              aria-label={f.form.option(i + 1)}
              placeholder={f.form.option(i + 1)}
              maxLength={POLL_OPTION_MAX}
              value={option}
              aria-invalid={problem === 'poll'}
              onChange={({ target }) => setOptions(options.map((old, k) => (k === i ? target.value : old)))}
            />
          ))}
          {wrong('poll')}
          <div className="poll-tools">
            {options.length < POLL_OPTIONS_MAX && (
              <button type="button" className="btn small" onClick={() => setOptions([...options, ''])}>
                <Icon name="plus" size={16} />
                {f.form.optionAdd}
              </button>
            )}
            <label className="check">
              <input
                type="checkbox"
                checked={multiple}
                onChange={({ target }) => setMultiple(target.checked)}
              />
              <span>{f.form.multiple}</span>
            </label>
          </div>
        </fieldset>
      )}
      {type === 'questions' && owner && (
        <>
          <p className="sub">{r.hint}</p>
          <label className="check">
            <input type="checkbox" checked={later} onChange={({ target }) => setLater(target.checked)} />
            <span>{r.later}</span>
          </label>
          {(['start', 'end'] as const).map(
            (key) =>
              (key === 'end' || later) && (
                <div className="moment" key={key}>
                  {(['day', 'time'] as const).map((part) => {
                    const id = key === 'end' && part === 'day' ? 'thread-round' : `thread-${key}-${part}`;
                    return (
                      <div className="field" key={part}>
                        <label htmlFor={id}>{part === 'day' ? r[key] : `${r.time} (${r[key]})`}</label>
                        <input
                          id={id}
                          type={part === 'day' ? 'date' : 'time'}
                          value={times[key][part]}
                          aria-invalid={problem === 'round'}
                          aria-describedby="thread-round-error thread-round-zone"
                          onChange={({ target }) =>
                            setTimes({ ...times, [key]: { ...times[key], [part]: target.value } })
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              ),
          )}
          <p className="err" id="thread-round-error" role="alert">
            {problem === 'round' && f.form.problems.round[timeProblem]}
          </p>
          <p className="sub" id="thread-round-zone">
            {r.zone(owner.zone)}
          </p>
          <label className="check">
            <input type="checkbox" checked={paid} onChange={({ target }) => setPaid(target.checked)} />
            <span>
              <strong>{r.offer}</strong>
              <small>{r.offerText}</small>
            </span>
          </label>
          {paid && (
            <PriceField
              id="thread-price"
              label={r.price}
              currency={owner.currency}
              value={price}
              error={problem === 'price' ? t.onboarding.priceInvalid : undefined}
              onChange={(value) => {
                setPrice(value);
                setProblem(null);
              }}
            />
          )}
        </>
      )}
      {type === 'post' ? (
        <div className="field">
          <label htmlFor="thread-post">{f.form.post}</label>
          <select {...invalid('post')} value={postId} onChange={({ target }) => setPostId(target.value)}>
            {posts.map((post) => (
              <option key={post.id} value={post.id}>
                {post.title}
              </option>
            ))}
          </select>
          <small>{f.form.postHint}</small>
          {wrong('post')}
        </div>
      ) : (
        <div className="field">
          <span id="thread-text-label">{f.form.text}</span>
          <ForumText
            id="thread-text"
            label={f.form.text}
            hint={f.form.textHint}
            value={[]}
            forumId={forum.id}
            describedBy="thread-error"
            onChange={setBlocks}
          />
        </div>
      )}
      {owner && (
        <label className="check">
          <input
            type="checkbox"
            checked={announcement}
            onChange={(event) => setAnnouncement(event.target.checked)}
          />
          <span>
            <strong>{f.inbox.publishNews}</strong>
            <small>{f.inbox.audience}</small>
          </span>
        </label>
      )}
      <FlairField forum={forum} value={flair} onChange={setFlair} />
      {needsName && (
        <div className="field">
          <label htmlFor="thread-name">{t.comments.name}</label>
          <input
            {...invalid('name')}
            autoComplete="nickname"
            maxLength={80}
            value={name}
            onChange={({ target }) => setName(target.value)}
          />
          <small>{t.comments.nameHint}</small>
          {wrong('name')}
        </div>
      )}
      <p className="err" role="alert" id="thread-error">
        {error}
      </p>
      <div className="actions">
        {onCancel ? (
          <button type="button" className="btn" onClick={onCancel} disabled={pending !== null}>
            {t.area.cancel}
          </button>
        ) : (
          <a className="btn" href={target}>
            {t.area.cancel}
          </a>
        )}
        <button className="bbtn" aria-disabled={pending !== null || upload.busy}>
          {f.form.send}
        </button>
      </div>
    </form>
  );
}
