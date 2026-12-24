'use client';
import { CAMPAIGN_TEXT_MAX, CAMPAIGN_TITLE_MAX } from '@aera/core/growth';
import { fromLocal, toLocal } from '@aera/core/time';
import Link from 'next/link';
import { useId, useState } from 'react';
import { api } from '@/lib/api';
import { postTime } from '@/lib/post-time';
import type { Campaign, PostDraft } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm } from '../area/sheet';
import { Dialog } from '../dialog';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { uploaded } from './links-fields';
import { PicturePicker } from './picture-picker';
import { Shell } from './shell';

type OfferKind = Campaign['offer']['kind'];
type Choices = { kind: OfferKind; items: { id: string; name: string }[] }[];

/** Neue Aktionsseite oder Änderungen daran. */
function CampaignForm({
  campaign,
  choices,
  onDone,
  onClose,
}: {
  campaign: Campaign | null;
  choices: Choices;
  onDone: (campaign: Campaign) => void;
  onClose: () => void;
}) {
  const { area, campaigns: t } = useMessages();
  const { user } = useArea().data;
  const zone = user.time_zone;
  const id = useId();
  const [image, setImage] = useState(campaign?.image ?? null);
  const [wrong, setWrong] = useState<{ field: 'title' | 'start' | 'end'; text: string } | null>(null);
  const { run, pending, error } = useAction();
  const start = campaign && toLocal(campaign.starts_at, zone);
  const end = campaign?.ends_at ? toLocal(campaign.ends_at, zone) : null;
  const err = (field: string) => (wrong?.field === field ? wrong.text : '');
  const fail = (field: 'title' | 'start' | 'end', text: string) => {
    setWrong({ field, text });
    document.getElementById(`${id}-${field}`)?.focus();
  };
  const moment = (field: 'start' | 'end', label: string, timeLabel: string, value: typeof start) => (
    <>
      <div className="moment">
        <div className="field">
          <label htmlFor={`${id}-${field}`}>{label}</label>
          <input
            id={`${id}-${field}`}
            name={`${field}_day`}
            type="date"
            defaultValue={value?.day}
            aria-invalid={Boolean(err(field))}
            aria-describedby={`${id}-${field}-error ${id}-zone`}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-${field}-time`}>{timeLabel}</label>
          <input
            id={`${id}-${field}-time`}
            name={`${field}_time`}
            type="time"
            defaultValue={value?.time ?? (field === 'start' ? '18:00' : '23:59')}
            aria-invalid={Boolean(err(field))}
            aria-describedby={`${id}-${field}-error ${id}-zone`}
          />
        </div>
      </div>
      <p className="err" id={`${id}-${field}-error`}>
        {err(field)}
      </p>
    </>
  );
  return (
    <Dialog title={campaign ? t.edit(campaign.title) : t.add} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onChange={() => setWrong(null)}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const text = (name: string) => String(form.get(name) ?? '').trim();
          const at = (field: string) =>
            text(`${field}_day`) && text(`${field}_time`)
              ? fromLocal(text(`${field}_day`), text(`${field}_time`), zone).toISOString()
              : null;
          const [starts_at, ends_at] = [at('start'), at('end')];
          if (!text('title')) return fail('title', t.titleMissing);
          if (!starts_at) return fail('start', t.startMissing);
          if (ends_at && ends_at <= starts_at) return fail('end', t.endWrong);
          const [kind, offerId] = text('offer').split(':');
          void run('save', async () =>
            onDone(
              await api<Campaign>(
                campaign ? 'PATCH' : 'POST',
                campaign ? `/campaigns/${campaign.id}` : '/campaigns',
                {
                  title: text('title'),
                  text: text('text'),
                  offer: { kind, id: offerId },
                  starts_at,
                  ends_at,
                  image_media_id: image?.media_id ?? null,
                },
              ),
            ),
          );
        }}
      >
        <div className="field">
          <label htmlFor={`${id}-title`}>{t.title}</label>
          <input
            id={`${id}-title`}
            name="title"
            maxLength={CAMPAIGN_TITLE_MAX}
            autoComplete="off"
            defaultValue={campaign?.title}
            aria-invalid={Boolean(err('title'))}
            aria-describedby={`${id}-title-error`}
          />
          <p className="err" id={`${id}-title-error`}>
            {err('title')}
          </p>
        </div>
        <div className="field">
          <label htmlFor={`${id}-text`}>{t.body}</label>
          <textarea
            id={`${id}-text`}
            name="text"
            rows={4}
            maxLength={CAMPAIGN_TEXT_MAX}
            defaultValue={campaign?.text}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-offer`}>{t.offer}</label>
          <select
            id={`${id}-offer`}
            name="offer"
            defaultValue={campaign ? `${campaign.offer.kind}:${campaign.offer.id}` : undefined}
            aria-describedby={`${id}-offer-hint`}
          >
            {choices.map(({ kind, items }) => (
              <optgroup key={kind} label={t.kinds[kind]}>
                {items.map((item) => (
                  <option key={item.id} value={`${kind}:${item.id}`}>
                    {item.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <p className="sub" id={`${id}-offer-hint`}>
            {t.offerHint}
          </p>
        </div>
        {moment('start', t.start, t.startTime, start)}
        {moment('end', t.end, t.endTime, end)}
        <p className="sub" id={`${id}-zone`}>
          {t.zone(zone)}
        </p>
        <PicturePicker
          image={image}
          className="share-thumb"
          texts={t.picture}
          testId="campaign-picture"
          onChange={async (mediaId) => setImage(mediaId ? uploaded(mediaId) : null)}
        />
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {area.cancel}
          </button>
          <button className="btn primary" aria-disabled={pending !== null}>
            {t.save}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** Aktionsseiten mit Countdown und Warteliste (W-6). */
export function Campaigns({ first, posts, home }: { first: Campaign[]; posts: PostDraft[]; home: string }) {
  const { area, studio, campaigns: t } = useMessages();
  const locale = useLocale();
  const { data, say } = useArea();
  const [items, setItems] = useState(first);
  const [editing, setEditing] = useState<Campaign | 'new' | null>(null);
  const [removing, setRemoving] = useState<Campaign | null>(null);
  const { run, pending, error } = useAction();
  const choices: Choices = (
    [
      { kind: 'tier', items: data.tiers.filter((tier) => tier.status !== 'archived') },
      { kind: 'product', items: data.products.filter((product) => product.status !== 'archived') },
      { kind: 'post', items: posts.map(({ id, title }) => ({ id, name: title })) },
    ] satisfies Choices
  ).filter((choice) => choice.items.length);
  const put = (next: Campaign) =>
    setItems((list) =>
      list.some((item) => item.id === next.id)
        ? list.map((item) => (item.id === next.id ? next : item))
        : [next, ...list],
    );
  const time = (at: string) => postTime(at, data.user.time_zone, locale);
  const add = (
    <button type="button" className="btn" onClick={() => setEditing('new')}>
      <Icon name="plus" size={18} />
      {t.add}
    </button>
  );
  return (
    <Shell view="campaigns" actions={items.length && choices.length ? add : undefined}>
      <p className="sub">{t.text}</p>
      <section className="panel" aria-label={studio.campaigns}>
        {items.length ? (
          <ul>
            {items.map((item) => {
              const url = `${home}/aktion/${item.slug}`;
              const live = item.status === 'published';
              return (
                <li className="post-row campaign-row" key={item.id}>
                  <span className="post-info">
                    <strong>{item.title}</strong>
                    <small>
                      {item.offer.name} · {t.starts(time(item.starts_at))}
                      {item.ends_at && ` · ${t.ends(time(item.ends_at))}`}
                    </small>
                    {(item.waitlist_count > 0 || item.notified_at) && (
                      <small>
                        {[
                          item.waitlist_count > 0 && t.waiting(item.waitlist_count),
                          item.notified_at && t.notified,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    )}
                    {live && !item.offer.for_sale && item.state !== 'ended' && (
                      <small className="warn-text">{t.notForSale}</small>
                    )}
                  </span>
                  <span className={live && item.state !== 'ended' ? 'tag' : 'tag calm'}>
                    {live ? t.states[item.state] : t.draft}
                  </span>
                  <span className="refer-actions">
                    <button
                      type="button"
                      className={live ? 'btn small' : 'btn small primary'}
                      aria-label={`${live ? t.unpublish : t.publish}: ${item.title}`}
                      aria-disabled={pending !== null}
                      onClick={() =>
                        void run('status', async () => {
                          const status = live ? 'draft' : 'published';
                          put(await api<Campaign>('PATCH', `/campaigns/${item.id}`, { status }));
                          say(live ? t.unpublished : t.published);
                        })
                      }
                    >
                      {live ? t.unpublish : t.publish}
                    </button>
                    <a
                      className="icon-btn"
                      href={url}
                      target="_blank"
                      rel="noopener"
                      aria-label={`${t.view}: ${item.title}`}
                    >
                      <Icon name="external" size={18} />
                    </a>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t.copy(item.title)}
                      onClick={() =>
                        navigator.clipboard.writeText(url).then(
                          () => say(area.copied),
                          () => say(area.copyFailed(url)),
                        )
                      }
                    >
                      <Icon name="copy" size={18} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t.edit(item.title)}
                      onClick={() => setEditing(item)}
                    >
                      <Icon name="edit" size={18} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t.remove(item.title)}
                      onClick={() => setRemoving(item)}
                    >
                      <Icon name="trash" size={18} />
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="nothing">
            <p>{choices.length ? t.none : t.noOffer}</p>
            {choices.length ? (
              add
            ) : (
              <Link className="btn" href="/studio/angebote">
                {t.toOffers}
              </Link>
            )}
          </div>
        )}
      </section>
      <p className="err" role="alert">
        {error}
      </p>
      {editing && (
        <CampaignForm
          campaign={editing === 'new' ? null : editing}
          choices={choices}
          onClose={() => setEditing(null)}
          onDone={(next) => {
            put(next);
            setEditing(null);
            say(t.saved);
          }}
        />
      )}
      {removing && (
        <Confirm
          title={t.removeTitle(removing.title)}
          text={t.removeText(removing.waitlist_count)}
          action={t.removeAction}
          pending={pending !== null}
          onClose={() => setRemoving(null)}
          onConfirm={() =>
            void run('remove', async () => {
              try {
                await api('DELETE', `/campaigns/${removing.id}`);
                setItems((list) => list.filter((item) => item.id !== removing.id));
                say(t.removed);
              } finally {
                setRemoving(null);
              }
            })
          }
        />
      )}
    </Shell>
  );
}
