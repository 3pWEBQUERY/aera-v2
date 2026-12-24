'use client';
import { GUEST_NOTE_MAX, GUEST_TOPIC_MAX, SPLIT_MAX_BPS } from '@aera/core/splits';
import { useId, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { parsePrice } from '@/lib/money';
import type { GuestPost } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm, FormSheet } from '../area/sheet';
import { useMessages } from '../i18n';
import { PartnerFace, percentOf } from '../splits';
import { useAction } from '../use-action';

type Sheet = { onDone: (text: string) => void; onClose: () => void };

function InviteSheet({ onDone, onClose }: Sheet) {
  const { guests: t } = useMessages();
  const id = useId();
  const [wrong, setWrong] = useState<{ field: string; text: string } | null>(null);
  const { run, pending, error } = useAction();
  const show = (field: string, code: string) => {
    setWrong({ field, text: t.wrong[code] ?? t.wrong.not_found! });
    document.getElementById(`${id}-${field}`)?.focus();
  };
  const described = (field: string) => ({
    id: `${id}-${field}`,
    'aria-invalid': wrong?.field === field,
    'aria-describedby': `${id}-${field}-hint ${id}-${field}-error`,
  });
  const below = (field: string, hint: string) => (
    <>
      <p className="sub" id={`${id}-${field}-hint`}>
        {hint}
      </p>
      <p className="err" id={`${id}-${field}-error`}>
        {wrong?.field === field && wrong.text}
      </p>
    </>
  );
  return (
    <FormSheet
      title={t.invite}
      action={t.send}
      pending={pending !== null}
      error={error}
      onClose={onClose}
      onChange={() => setWrong(null)}
      onSubmit={(form) => {
        const text = (name: string) => String(form.get(name) ?? '').trim();
        const to = text('to');
        const bps = /^0+$/.test(text('percent')) ? 0 : parsePrice(text('percent'));
        if (!to) return show('to', 'required');
        // «25» sind 2500 Basispunkte. Unter einem Prozent geht nur 0.
        if (bps === null || bps > SPLIT_MAX_BPS || (bps > 0 && bps < 100)) return show('percent', 'percent');
        void run('invite', async () => {
          try {
            await api<GuestPost>('POST', '/guest-posts', {
              to,
              share_bps: bps,
              topic: text('topic') || null,
            });
          } catch (err) {
            if (err instanceof ApiError && err.fields.to) return show('to', err.fields.to);
            throw err;
          }
          onDone(t.sent);
        });
      }}
    >
      <div className="field">
        <label htmlFor={`${id}-to`}>{t.to}</label>
        <input
          name="to"
          maxLength={254}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          {...described('to')}
        />
        {below('to', t.toHint)}
      </div>
      <div className="field short-field">
        <label htmlFor={`${id}-percent`}>{t.percent}</label>
        <input name="percent" inputMode="decimal" autoComplete="off" {...described('percent')} />
        {below('percent', t.percentHint)}
      </div>
      <div className="field">
        <label htmlFor={`${id}-topic`}>{t.topic}</label>
        <textarea name="topic" rows={3} maxLength={GUEST_TOPIC_MAX} {...described('topic')} />
        {below('topic', t.topicHint)}
      </div>
    </FormSheet>
  );
}

function ReturnSheet({ item, onDone, onClose }: Sheet & { item: GuestPost }) {
  const { guests: t } = useMessages();
  const [missing, setMissing] = useState(false);
  const { run, pending, error } = useAction();
  return (
    <FormSheet
      title={t.giveBackTitle(item.partner.name)}
      action={t.giveBack}
      pending={pending !== null}
      error={error}
      onClose={onClose}
      onChange={() => setMissing(false)}
      onSubmit={(form) => {
        const note = String(form.get('note') ?? '').trim();
        if (!note) {
          setMissing(true);
          return document.getElementById('guest-note')?.focus();
        }
        void run('return', async () => {
          await api('POST', `/guest-posts/${item.id}/return`, { note });
          onDone(t.givenBack);
        });
      }}
    >
      <p>{t.giveBackText}</p>
      <div className="field">
        <label htmlFor="guest-note">{t.note}</label>
        <textarea
          id="guest-note"
          name="note"
          rows={4}
          maxLength={GUEST_NOTE_MAX}
          aria-invalid={missing}
          aria-describedby="guest-note-error"
        />
        <p className="err" id="guest-note-error">
          {missing && t.noteMissing}
        </p>
      </div>
    </FormSheet>
  );
}

function SubmitSheet({ item, onDone, onClose }: Sheet & { item: GuestPost }) {
  const { area, guests: t } = useMessages();
  const { data } = useArea();
  const posts = data.posts.filter(({ status }) => status !== 'blocked');
  const [wrong, setWrong] = useState<string | null>(null);
  const { run, pending, error } = useAction();
  const show = (code: string) => {
    setWrong(t.postWrong[code] ?? t.postWrong.incomplete!);
    document.getElementById('guest-post')?.focus();
  };
  return (
    <FormSheet
      title={t.submitTitle(item.partner.name)}
      action={t.submit}
      pending={pending !== null}
      error={error}
      onClose={onClose}
      onChange={() => setWrong(null)}
      onSubmit={(form) => {
        const post_id = String(form.get('post') ?? '');
        if (!post_id) return show('required');
        void run('submit', async () => {
          try {
            await api('POST', `/me/guest-posts/${item.id}/submit`, { post_id });
          } catch (err) {
            if (err instanceof ApiError && err.fields.post_id) return show(err.fields.post_id);
            throw err;
          }
          onDone(t.submitted);
        });
      }}
    >
      {item.topic && <p>{t.topicIs(item.topic)}</p>}
      {item.note && <p>{t.noteIs(item.note)}</p>}
      <div className="field">
        <label htmlFor="guest-post">{t.pickPost}</label>
        <select
          id="guest-post"
          name="post"
          defaultValue={posts.find(({ id }) => id === item.post?.id)?.id ?? ''}
          aria-invalid={wrong !== null}
          aria-describedby="guest-post-hint guest-post-error"
        >
          <option value="">{t.pick}</option>
          {posts.map(({ id, title }) => (
            <option key={id} value={id}>
              {title || area.untitled}
            </option>
          ))}
        </select>
        <p className="sub" id="guest-post-hint">
          {posts.length ? t.pickHint : t.noPosts}
        </p>
        <p className="err" id="guest-post-error">
          {wrong}
        </p>
      </div>
      <p className="sub">
        {t.terms(item.partner.name)} {item.share_bps > 0 && t.termsShare(percentOf(item))}
      </p>
    </FormSheet>
  );
}

/** Gast-Beiträge: wer für diese Seite schreibt und für wen sie selbst schreibt (P-4). */
export function GuestPosts({
  hosting,
  writing,
  payoutReady,
}: {
  hosting: GuestPost[];
  writing: GuestPost[];
  payoutReady: boolean;
}) {
  const { guests: t } = useMessages();
  const { data, say, open, refresh } = useArea();
  const secured = data.user.mfa_verified;
  const [sheet, setSheet] = useState<
    { kind: 'invite' } | { kind: 'return' | 'submit' | 'back'; item: GuestPost }
  >();
  const { run, pending, error } = useAction();
  const done = (text: string) => {
    setSheet(undefined);
    say(text);
    refresh();
  };
  const drop = (path: string, text: string) =>
    run('drop', async () => {
      try {
        await api('DELETE', path);
        say(text);
      } finally {
        setSheet(undefined);
        refresh();
      }
    });
  const row = (item: GuestPost, side: 'host' | 'guest', actions: React.ReactNode) => {
    const back = item.status === 'invited' && item.note;
    const status = back ? (side === 'host' ? t.returned : t.needsChange) : t[side][item.status];
    return (
      <li className="post-row refer-row" key={item.id}>
        <PartnerFace partner={item.partner} />
        <span className="post-info">
          <strong>{item.post ? `${item.post.title} · ${item.partner.name}` : item.partner.name}</strong>
          <small>
            {side === 'host' ? t.hosting : t.writing} ·{' '}
            {item.share_bps ? t.share(percentOf(item)) : t.noShare}
          </small>
          {item.topic && !item.post && <small>{t.topicIs(item.topic)}</small>}
          {item.note && <small>{t.noteIs(item.note)}</small>}
          <small>{status}</small>
        </span>
        <span className="refer-actions">{actions}</span>
      </li>
    );
  };
  const button = (item: GuestPost, label: string, onClick: () => void, primary = false) => (
    <button
      type="button"
      className={primary ? 'btn small primary' : 'btn small'}
      aria-label={`${label}: ${item.partner.name}`}
      aria-disabled={pending !== null}
      onClick={onClick}
    >
      {label}
    </button>
  );
  const view = ({ post, partner }: GuestPost) =>
    post?.url && (
      <a
        className="btn small"
        href={post.url}
        target="_blank"
        rel="noopener"
        aria-label={`${t.view}: ${post.title}, ${partner.name}`}
      >
        {t.view}
      </a>
    );
  return (
    <section className="panel" aria-labelledby="guest-posts">
      <header className="between">
        <h2 id="guest-posts">{t.title}</h2>
        {secured && (
          <button type="button" className="btn small" onClick={() => setSheet({ kind: 'invite' })}>
            {t.invite}
          </button>
        )}
      </header>
      {hosting.length + writing.length ? (
        <ul>
          {writing.map((item) =>
            row(
              item,
              'guest',
              <>
                {item.status === 'invited' &&
                  button(item, t.decline, () => void drop(`/me/guest-posts/${item.id}`, t.declined))}
                {item.status === 'invited' &&
                  secured &&
                  (payoutReady || !item.share_bps) &&
                  button(item, t.submit, () => setSheet({ kind: 'submit', item }), true)}
                {item.status === 'submitted' &&
                  button(item, t.takeBack, () => setSheet({ kind: 'back', item }))}
                {view(item)}
              </>,
            ),
          )}
          {hosting.map((item) =>
            row(
              item,
              'host',
              <>
                {item.status === 'invited' &&
                  button(item, t.withdraw, () => void drop(`/guest-posts/${item.id}`, t.inviteWithdrawn))}
                {item.status === 'submitted' && (
                  <>
                    {button(item, t.giveBack, () => setSheet({ kind: 'return', item }))}
                    {button(item, t.open, () => open({ kind: 'post', id: item.post!.id }), true)}
                  </>
                )}
                {view(item)}
              </>,
            ),
          )}
        </ul>
      ) : (
        <div className="nothing">
          <p>{t.none}</p>
        </div>
      )}
      <p className="err" role="alert">
        {error}
      </p>
      {sheet?.kind === 'invite' && <InviteSheet onDone={done} onClose={() => setSheet(undefined)} />}
      {sheet?.kind === 'return' && (
        <ReturnSheet item={sheet.item} onDone={done} onClose={() => setSheet(undefined)} />
      )}
      {sheet?.kind === 'submit' && (
        <SubmitSheet item={sheet.item} onDone={done} onClose={() => setSheet(undefined)} />
      )}
      {sheet?.kind === 'back' && (
        <Confirm
          title={t.takeBackTitle}
          text={t.takeBackText(sheet.item.partner.name)}
          action={t.takeBack}
          pending={pending !== null}
          onClose={() => setSheet(undefined)}
          onConfirm={() => void drop(`/me/guest-posts/${sheet.item.id}`, t.takenBack)}
        />
      )}
    </section>
  );
}
