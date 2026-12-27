'use client';
import { WISH_MIN, WISH_MAX, wishFee, wishTotal } from '@aera/core/goals';
import Link from 'next/link';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { imagePath } from '@/lib/images';
import { formatPrice, parsePrice, priceText } from '@/lib/money';
import type { ManagedWishlist, Wish } from '@/lib/types';
import { useArea } from '../area/area';
import { Sheet } from '../area/sheet';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useUpload } from '../use-upload';
import { birthdayLabel, linkToWish, ShareWish, WishImage } from './public';
import s from './wishlist.module.css';

type Proposal = ManagedWishlist['proposals'][number];
type Draft = { wish?: Wish; proposal?: Proposal };
type Product = { title: string; price: number | null; currency?: string; picture: string | null };
type Save = (path: string, body: object) => Promise<void>;
const preferences = ({ enabled, suggestions, stream, thanks, birthday }: ManagedWishlist) => ({
  enabled,
  suggestions,
  stream,
  thanks,
  birthday,
});

function EditorActions({
  error,
  pending,
  disabled = false,
}: {
  error: string;
  pending: boolean;
  disabled?: boolean;
}) {
  const { area } = useMessages();
  return (
    <>
      {error && (
        <p role="alert" className="err">
          {error}
        </p>
      )}
      <button
        type="button"
        className="btn"
        onClick={(e) => e.currentTarget.closest('dialog')?.requestClose()}
      >
        {area.cancel}
      </button>
      <button className="btn primary" disabled={pending || disabled}>
        {pending ? area.saving : area.save}
      </button>
    </>
  );
}

function Settings({
  list,
  save,
  close,
  error,
  busy,
}: {
  list: ManagedWishlist;
  save: Save;
  close: () => void;
  error: string;
  busy: boolean;
}) {
  const { wishes: t, goals } = useMessages();
  const [dirty, setDirty] = useState(false);
  return (
    <Sheet
      title={t.manage}
      onClose={close}
      dirty={dirty}
      onSubmit={(form) => {
        if (busy || !form.reportValidity()) return;
        const data = new FormData(form);
        const day = String(data.get('day')).trim().replace(/\.$/, '');
        void save('settings', {
          enabled: data.has('enabled'),
          suggestions: data.has('suggestions'),
          stream: data.has('stream'),
          thanks: data.get('thanks'),
          birthday: day
            ? day
                .split('.')
                .reverse()
                .map((x) => x.padStart(2, '0'))
                .join('-')
            : null,
        });
      }}
      side={
        <div className="stack wide" onChange={() => setDirty(true)}>
          <label className={s.check}>
            <input name="enabled" type="checkbox" defaultChecked={list.enabled} />
            {t.visible}
          </label>
          <label className={s.check}>
            <input name="suggestions" type="checkbox" defaultChecked={list.suggestions} />
            {t.suggestions}
          </label>
          <label className={s.check}>
            <input name="stream" type="checkbox" defaultChecked={list.stream} />
            {t.stream}
          </label>
          <Link className={s.external} href="/studio/stream-alerts">
            {goals.toOverlay} ↗
          </Link>
        </div>
      }
      footer={<EditorActions error={error} pending={busy} />}
    >
      <div className="stack wide" onChange={() => setDirty(true)}>
        <label className="field">
          {t.date}
          <input
            name="day"
            pattern="[0-9]{1,2}[.][0-9]{1,2}[.]?"
            placeholder="25.03."
            maxLength={6}
            defaultValue={birthdayLabel(list.birthday)}
          />
        </label>
        <label className="field">
          {t.thanks}
          <textarea name="thanks" maxLength={360} rows={5} placeholder={t.done} defaultValue={list.thanks} />
        </label>
      </div>
    </Sheet>
  );
}

function ProductForm({
  draft: { wish, proposal },
  save,
  close,
  error,
  busy,
}: {
  draft: Draft;
  save: Save;
  close: () => void;
  error: string;
  busy: boolean;
}) {
  const { wishes: t, area, goals } = useMessages();
  const { creator } = useArea().data;
  const currency = creator.default_currency;
  const price = (n: number) => formatPrice(n, currency);
  const [dirty, setDirty] = useState(false);
  const [link, setLink] = useState(wish?.url ?? proposal?.url ?? '');
  const [title, setTitle] = useState(wish?.title ?? proposal?.title ?? '');
  const [input, setInput] = useState(wish ? priceText(wish.target_minor) : '');
  const [media, setMedia] = useState(wish?.image?.media_id ?? null);
  const [picture, setPicture] = useState(wish?.image ? imagePath(wish.image) : '');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [hint, setHint] = useState('');
  const upload = useUpload('public_image');
  const amount = parsePrice(input) ?? 0;
  const valid = amount >= WISH_MIN && amount <= WISH_MAX;
  const pending = loading || busy || upload.busy;
  const image = (src: string, next: File | null) => {
    setDirty(true);
    setMedia(null);
    setPicture(src);
    setFile(next);
  };
  async function read() {
    setLoading(true);
    setHint('');
    try {
      const data = await api<Product>('POST', '/wishlist/import', { url: link.trim() });
      setDirty(true);
      if (data.title) setTitle(data.title);
      if (data.price && data.currency === currency) setInput(priceText(data.price));
      else setInput('');
      if (data.picture) {
        const bytes = Uint8Array.from(atob(data.picture.split(',')[1]!), (c) => c.charCodeAt(0));
        image(data.picture, new File([bytes], 'wunsch.webp', { type: 'image/webp' }));
      }
      setHint(
        (data.price && data.currency !== currency
          ? (data.currency ?? '') + ' ' + priceText(data.price) + ' · '
          : '') + t.check,
      );
    } catch {
      setHint(t.manual);
    } finally {
      setLoading(false);
    }
  }
  return (
    <Sheet
      title={wish ? goals.edit(wish.title) : t.add}
      onClose={close}
      dirty={dirty}
      onSubmit={async (form) => {
        if (!valid || pending || !title.trim() || !form.reportValidity()) return;
        const data = new FormData(form);
        let media_id = media;
        if (file) {
          if (!upload.valid(file)) return;
          const result = await upload.upload(file);
          if (!result) return;
          media_id = result.id;
          setMedia(media_id);
          setFile(null);
        }
        await save('items', {
          id: wish?.id,
          suggestion_id: proposal?.id,
          title,
          url: link.trim() || null,
          description: data.get('description'),
          media_id,
          target_minor: amount,
          collective: data.has('collective'),
          birthday: data.has('birthday'),
        });
      }}
      side={
        <div className="stack wide" onChange={() => setDirty(true)}>
          <label className="field">
            {t.amount} ({currency})
            <input
              value={input}
              inputMode="decimal"
              placeholder={priceText(WISH_MIN) + ' – ' + priceText(WISH_MAX)}
              required
              maxLength={8}
              onChange={(e) => setInput(e.target.value)}
            />
          </label>
          {valid ? (
            <div className={s.bill}>
              <div className="between">
                <span>{t.fee}</span>
                <span>+ {price(wishFee(amount))}</span>
              </div>
              <div className="between">
                <b>{t.total}</b>
                <b>{price(wishTotal(amount))}</b>
              </div>
            </div>
          ) : (
            <small>
              {price(WISH_MIN)} – {price(WISH_MAX)}
            </small>
          )}
          <label className={s.check}>
            <input type="checkbox" name="collective" defaultChecked={wish?.collective} />
            {t.collective}
          </label>
          <label className={s.check}>
            <input type="checkbox" name="birthday" defaultChecked={wish?.birthday} />
            {t.birthday}
          </label>
        </div>
      }
      footer={
        <EditorActions error={error || upload.error} pending={pending} disabled={!valid || !title.trim()} />
      }
    >
      <div className="stack wide" onChange={() => setDirty(true)}>
        <div className={s.import}>
          <label className="field">
            {t.url}
            <input
              type="url"
              pattern="https://.*"
              placeholder="https://"
              maxLength={1600}
              value={link}
              readOnly={pending}
              onChange={(e) => setLink(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="btn"
            disabled={pending || !link.trim().startsWith('https://')}
            onClick={read}
          >
            {loading ? '…' : t.fetch}
          </button>
        </div>
        {hint && <small role="status">{hint}</small>}
        <label className="field">
          {t.product}
          <input value={title} required maxLength={80} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div className="field">
          <div className="between">
            <span>{t.photo}</span>
            {picture && (
              <button
                type="button"
                className="icon-btn"
                disabled={pending}
                aria-label={area.remove(t.photo)}
                onClick={() => image('', null)}
              >
                <Icon name="trash" />
              </button>
            )}
          </div>
          <label className={s.picker}>
            {picture && <img alt="" src={picture} />}
            <span className="btn small">
              <Icon name="upload" size={17} />
              {picture ? area.editor.productCoverChange : area.editor.productCoverAdd}
            </span>
            <input
              type="file"
              aria-label={t.photo}
              accept="image/jpeg,image/png,image/webp"
              disabled={pending}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f && upload.valid(f)) {
                  const reader = new FileReader();
                  setLoading(true);
                  reader.onload = () => image(String(reader.result), f);
                  reader.onloadend = () => setLoading(false);
                  reader.readAsDataURL(f);
                }
              }}
            />
          </label>
        </div>
        <label className="field">
          {t.why}
          <textarea name="description" defaultValue={wish?.description} rows={4} maxLength={600} />
        </label>
      </div>
    </Sheet>
  );
}

function Overview({ list }: { list: ManagedWishlist }) {
  const { wishes: t } = useMessages();
  const locale = useLocale();
  const amounts = new Map<string, number>();
  for (const w of list.items) amounts.set(w.currency, (amounts.get(w.currency) ?? 0) + w.raised_minor);
  return (
    <>
      <div className={s.numbers}>
        <div>
          <small>{t.support}</small>
          <strong>
            {Array.from(amounts, ([currency, n]) => formatPrice(n, currency)).join(' · ') || '–'}
          </strong>
        </div>
        <div>
          <small>{t.raised}</small>
          <strong>{list.items.filter((w) => w.raised_minor >= w.target_minor).length}</strong>
        </div>
        <div>
          <small>{t.open}</small>
          <strong>{list.items.filter((w) => !w.archived && w.raised_minor < w.target_minor).length}</strong>
        </div>
      </div>
      {list.contributions.length > 0 && (
        <details>
          <summary>{t.support}</summary>
          {list.contributions.map((c) => (
            <div key={c.id} className={s.item}>
              <div className={s.detail}>
                <b>{c.title}</b>
                <small>
                  {c.name ?? '🎁'} · {new Date(c.paid_at).toLocaleDateString(locale)}
                </small>
                {c.message && <p>{c.message}</p>}
              </div>
              <b>{formatPrice(c.amount_minor, c.currency)}</b>
            </div>
          ))}
        </details>
      )}
    </>
  );
}

export function WishManager({
  first,
  compact = false,
  changed,
}: {
  first: ManagedWishlist;
  compact?: boolean;
  changed?: (list: ManagedWishlist) => void;
}) {
  const { area, wishes: t, goals, studio } = useMessages();
  const {
    data: { creator },
    say,
  } = useArea();
  const [list, setList] = useState(first);
  const [tab, setTab] = useState<'items' | 'archive' | 'proposals'>('items');
  const [dialog, setDialog] = useState<Draft | 'settings' | null>(null);
  const [busy, setBusy] = useState(false);
  const [visibility, setVisibility] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const active = list.items.filter((w) => !w.archived);
  const archived = list.items.filter((w) => w.archived);
  const url = creator.url;
  function edit(value: typeof dialog) {
    setError('');
    setDialog(value);
  }
  const close = () => edit(null);
  const save: Save = async (path, body) => {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const result = await api<ManagedWishlist>(
        path === 'settings' ? 'PUT' : 'POST',
        '/wishlist/' + path,
        body,
      );
      setList(result);
      changed?.(result);
      if (path === 'items') setTab('items');
      close();
      say(area.saved);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'wish_locked' ? t.locked : t.error);
    } finally {
      setBusy(false);
    }
  };
  function organize(id: string, action: string) {
    void save('organize', { id, action });
  }
  const props = { save, close, busy, error };
  return (
    <div className={s.manager}>
      <div className={s.heading}>
        <div className={s.row}>
          {compact && <h2>{t.title}</h2>}
          <label className={s.check}>
            <input
              type="checkbox"
              checked={visibility ?? list.enabled}
              disabled={busy}
              onChange={(e) => {
                const enabled = e.target.checked;
                setVisibility(enabled);
                void save('settings', { ...preferences(list), enabled }).finally(() => setVisibility(null));
              }}
            />
            {t.visible}
          </label>
          {list.enabled && <ShareWish url={linkToWish(url)} title={t.title} />}
        </div>
        <div className={s.row}>
          {compact && (
            <Link href="/studio/wunschliste" className="btn small">
              {area.studio} ↗
            </Link>
          )}
          <button
            type="button"
            className="btn small"
            aria-label={compact ? t.manage : `${studio.settings} · ${t.manage}`}
            title={compact ? t.manage : undefined}
            disabled={busy}
            onClick={() => edit('settings')}
          >
            <Icon name="settings" size={17} />
            {!compact && studio.settings}
          </button>
          <button type="button" className="btn small primary" disabled={busy} onClick={() => edit({})}>
            <Icon name="plus" size={16} />
            {t.add}
          </button>
        </div>
      </div>
      <div className={s.note}>
        <strong>{list.mode === 'test' ? t.test : t.off}</strong>
        <span>
          {t.info} {t.fee}
        </span>
      </div>
      {!compact && <Overview list={list} />}
      <div className={s.filters}>
        {(
          [
            ['items', t.all, active.length],
            ['archive', t.archived, archived.length],
            ['proposals', t.suggestions, list.proposals.length],
          ] as const
        ).map(([id, title, count]) => (
          <button
            key={id}
            className={tab === id ? 'btn primary' : 'btn'}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
          >
            {title} · {count}
          </button>
        ))}
      </div>
      {!dialog && error && (
        <p role="alert" className="err">
          {error}
        </p>
      )}
      <div>
        {tab === 'proposals'
          ? list.proposals.map((p) => (
              <div className={s.item} key={p.id}>
                <div className={s.detail}>
                  <b>{p.title}</b>
                  {p.url && <small>{p.url}</small>}
                </div>
                <button
                  className="btn small"
                  type="button"
                  disabled={busy}
                  onClick={() => edit({ proposal: p })}
                >
                  {t.add}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={area.remove(p.title)}
                  disabled={busy}
                  onClick={() => organize(p.id, 'decline')}
                >
                  <Icon name="trash" />
                </button>
              </div>
            ))
          : (tab === 'items' ? active : archived).map((w, index) => {
              const price = (n: number) => formatPrice(n, w.currency);
              const locked = w.raised_minor > 0 || w.reserved_minor > 0;
              return (
                <div className={s.item} key={w.id}>
                  <WishImage wish={w} />
                  <div className={s.detail}>
                    <b>{w.title}</b>
                    <small>
                      {price(w.raised_minor)} {goals.of(price(w.target_minor))} ·{' '}
                      {goals.people(w.contributors)}
                    </small>
                    {w.birthday && (
                      <small>
                        {t.birthday} {birthdayLabel(list.birthday)}
                      </small>
                    )}
                    {w.reserved_minor > 0 && (
                      <small>
                        {t.pending} · {price(w.reserved_minor)}
                      </small>
                    )}
                    {w.raised_minor >= w.target_minor ? (
                      <strong className={s.success}>{t.raised}</strong>
                    ) : (
                      <progress max={w.target_minor} value={w.raised_minor} aria-label={w.title} />
                    )}
                  </div>
                  <div className={s.tools}>
                    {w.archived ? (
                      <button
                        type="button"
                        className="btn small"
                        disabled={busy}
                        onClick={() => organize(w.id, 'restore')}
                      >
                        {t.restore}
                      </button>
                    ) : (
                      <>
                        {active.length > 1 && (
                          <>
                            <button
                              type="button"
                              disabled={busy || !index}
                              title={t.priority}
                              aria-label={t.priority + ' · ' + w.title}
                              onClick={() => organize(w.id, 'first')}
                            >
                              <Icon name="heart" size={17} />
                            </button>
                            <button
                              type="button"
                              disabled={busy || !index}
                              aria-label={area.up(w.title)}
                              onClick={() => organize(w.id, 'up')}
                            >
                              <Icon name="up" size={19} />
                            </button>
                            <button
                              type="button"
                              disabled={busy || index === active.length - 1}
                              aria-label={area.down(w.title)}
                              onClick={() => organize(w.id, 'down')}
                            >
                              <Icon name="down" size={19} />
                            </button>
                          </>
                        )}
                        {list.enabled && <ShareWish url={linkToWish(url, w.id)} title={w.title} />}
                        {!locked && (
                          <button
                            type="button"
                            disabled={busy}
                            title={area.edit}
                            aria-label={goals.edit(w.title)}
                            onClick={() => edit({ wish: w })}
                          >
                            <Icon name="edit" size={17} />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          title={t.archive}
                          aria-label={t.archive + ' · ' + w.title}
                          onClick={() => organize(w.id, 'archive')}
                        >
                          <Icon name="archive" size={17} />
                        </button>
                      </>
                    )}
                    {!locked && (
                      <button
                        type="button"
                        title={area.remove(w.title)}
                        aria-label={area.remove(w.title)}
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(goals.removeTitle(w.title))) organize(w.id, 'delete');
                        }}
                      >
                        <Icon name="trash" size={17} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
        {(tab === 'items'
          ? !active.length
          : tab === 'archive'
            ? !archived.length
            : !list.proposals.length) && (
          <div className={s.empty}>
            <Icon name="gift" size={28} />
            {tab === 'items' ? t.empty : tab === 'archive' ? t.archived + ' · 0' : t.suggestions + ' · 0'}
          </div>
        )}
      </div>
      {dialog === 'settings' ? (
        <Settings {...props} list={list} />
      ) : (
        dialog && <ProductForm {...props} draft={dialog} />
      )}
    </div>
  );
}
