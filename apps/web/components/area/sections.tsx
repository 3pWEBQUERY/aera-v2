'use client';
import { titlePlace, type PostDetail, type PostDisplay } from '@aera/core/post-display';
import { ABOUT_MAX, EVENTS_MAX, FAQ_MAX, opensLater, type PageEvent, type Question } from '@aera/core/page';
import Link from 'next/link';
import { useLayoutEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { imagePath, mediaPath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import { postFact } from '@/lib/post-facts';
import { timeAgo } from '@/lib/post-time';
import type { Section } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { FeedHead } from '../feed-post';
import { Icon } from '../icons';
import { TierCard, trialLabel } from '../tier-card';
import { MembershipTiers } from '../membership-tiers';
import { Benefits, eventDate, PriceLine, TipAmounts, TipHead } from '../page-parts';
import { useAction } from '../use-action';
import { useArea } from './area';
import { Editable } from './editable';
import { byPrice, monthlyPrice } from './offers';
import { FormSheet } from './sheet';
import { firstImage, opening, PostTiles, shapeOf, TileBody, TileText, tileStyle } from '../post-tiles';

interface Props {
  section: Section;
  onChange: (content: Section['content']) => void;
  onDone: () => void;
}

/** Leerer Bereich: sagt, was als Nächstes kommt, und führt gleich dorthin (MB-7). */
export function Blank({ text: [title, hint, action], onClick }: { text: string[]; onClick: () => void }) {
  return (
    <div className="blank">
      <span>
        <strong>{title}</strong>
        <small>{hint}</small>
      </span>
      <button type="button" className="btn" onClick={onClick}>
        <Icon name="plus" size={18} />
        {action}
      </button>
    </div>
  );
}
const More = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" className="btn small more" onClick={onClick}>
    <Icon name="plus" size={16} />
    {label}
  </button>
);

export function SectionBody(props: Props) {
  switch (props.section.kind) {
    case 'about':
      return <About {...props} />;
    case 'offers':
      return <Offers />;
    case 'shop':
      return <Shop />;
    case 'posts':
      return <Posts />;
    case 'events':
      return <Events {...props} />;
    case 'faq':
      return <Faq {...props} />;
    default:
      return null;
  }
}

/** Beim Einfügen fokussieren. Im nächsten Frame kann schon ein anderes Feld aktiv sein. */
function useFocusOnInsert() {
  const pending = useRef<string | null>(null);
  useLayoutEffect(() => {
    const id = pending.current;
    if (!id) return;
    pending.current = null;
    document.getElementById(id)?.focus();
  });
  return (id: string) => {
    pending.current = id;
  };
}

function About({ section, onChange, onDone }: Props) {
  const t = useMessages().area;
  const text = section.content.text ?? '';
  const [writing, setWriting] = useState(false);
  const focusOnInsert = useFocusOnInsert();
  if (!text && !writing) {
    return (
      <Blank
        text={t.empty.about}
        onClick={() => {
          focusOnInsert('about-text');
          setWriting(true);
        }}
      />
    );
  }
  return (
    <Editable
      id="about-text"
      className="cp-text"
      lines
      value={text}
      label={t.aboutText}
      placeholder={t.aboutHint}
      max={ABOUT_MAX}
      onChange={(value) => onChange({ text: value })}
      onDone={() => {
        setWriting(false);
        onDone();
      }}
    />
  );
}

/** Angebote auf der eigenen Seite. */
export function Offers() {
  const messages = useMessages();
  const t = messages.area;
  const { data, open, say, refresh } = useArea();
  const { run, error } = useAction();
  const currency = data.creator.default_currency;
  const on = (key: string) => data.features.some((f) => f.key === key && f.enabled);
  const tiers = on('memberships') ? [...data.tiers].sort(byPrice(currency)) : [];
  const tips = on('tips');
  if (!tiers.length && !tips) {
    return on('memberships') ? (
      <Blank text={t.empty.tier} onClick={() => open({ kind: 'tier' })} />
    ) : (
      <Blank text={t.empty.offers} onClick={() => open({ kind: 'offer' })} />
    );
  }
  return (
    <>
      <div className="offers">
        <MembershipTiers>
          {tiers.map((tier) => {
            const price = monthlyPrice(tier, currency);
            return (
              <TierCard key={tier.id} tier={tier}>
                {tier.status === 'draft' && <span className="tag warn">{t.isDraft}</span>}
                <h3>{tier.name}</h3>
                {price && (
                  <p className="price-line">
                    {formatPrice(price.amount_minor, price.currency)} <small>{messages.page.month}</small>
                  </p>
                )}
                {tier.trial_days && <p className="ok-line">{trialLabel(tier, messages.trial)}</p>}
                {tier.benefits.length ? (
                  <Benefits list={tier.benefits} />
                ) : (
                  <p className="todo">{t.benefitsMissing}</p>
                )}
                <button
                  type="button"
                  className="btn small"
                  aria-label={`${tier.name}: ${tier.benefits.length ? t.tierEdit : t.benefitsAdd}`}
                  onClick={() => open({ kind: 'tier', id: tier.id })}
                >
                  <Icon name="edit" size={16} />
                  {tier.benefits.length ? t.tierEdit : t.benefitsAdd}
                </button>
              </TierCard>
            );
          })}
        </MembershipTiers>
        {tips && (
          <div className="offer">
            <TipHead t={messages.page} />
            <TipAmounts />
            <button
              type="button"
              className="btn small"
              onClick={() =>
                run('tips', async () => {
                  const set = (enabled: boolean) => api('PATCH', '/creators/me/features/tips', { enabled });
                  await set(false);
                  refresh();
                  say(t.tipsOffDone, () => void set(true).then(refresh, () => {}));
                })
              }
            >
              {t.tipsOff}
            </button>
          </div>
        )}
      </div>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      <More label={t.moreOffer} onClick={() => open({ kind: 'offer' })} />
    </>
  );
}

export function Shop() {
  const locale = useLocale();
  const messages = useMessages();
  const t = messages.area;
  const { data, open, refresh } = useArea();
  const { run, error } = useAction();
  const { products, bundles } = data;
  const currency = data.creator.default_currency;
  const add = () => open({ kind: 'product' });
  if (!data.features.some((f) => f.key === 'shop' && f.enabled)) {
    return (
      <>
        <Blank
          text={t.empty.shopOff}
          onClick={() =>
            run('shop', async () => {
              await api('PATCH', '/creators/me/features/shop', { enabled: true });
              refresh();
            })
          }
        />
        {error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
      </>
    );
  }
  if (!products.length && !bundles.length) return <Blank text={t.empty.product} onClick={add} />;
  return (
    <>
      <div className="offers">
        {bundles.map((bundle) => (
          <div className="offer" key={bundle.id}>
            {bundle.cover && <img className="pic" src={imagePath(bundle.cover)} alt="" />}
            {bundle.status === 'draft' && <span className="tag warn">{t.isDraft}</span>}
            <h3>{bundle.name}</h3>
            <PriceLine prices={bundle.prices} currency={currency} t={messages} locale={locale} />
            <p className="sub">
              {messages.packs.count(
                bundle.partners.reduce(
                  (n, partner) => n + partner.products.length,
                  bundle.product_ids.length,
                ),
                bundle.course_ids.length,
              )}
            </p>
            <button
              type="button"
              className="btn small"
              aria-label={`${bundle.name}: ${messages.packs.editBundle}`}
              onClick={() => open({ kind: 'bundle', id: bundle.id })}
            >
              <Icon name="edit" size={16} />
              {messages.packs.editBundle}
            </button>
          </div>
        ))}
        {products.map((product) => (
          <div className="offer" key={product.id}>
            {product.cover && <img className="pic" src={imagePath(product.cover)} alt="" />}
            {product.status !== 'published' && (
              <span className="tag warn">{product.status === 'blocked' ? t.suspended : t.isDraft}</span>
            )}
            <h3>{product.name}</h3>
            <PriceLine prices={product.prices} currency={currency} t={messages} locale={locale} />
            {product.description && <p className="sub clamp">{product.description}</p>}
            <p className={product.license_keys_left === 0 ? 'todo' : 'sub'}>
              {product.available
                ? t.stock(product.available.reduce((a, b) => a + b, 0))
                : product.license_keys_left !== null
                  ? t.keysLeft(product.license_keys_left)
                  : product.files.length
                    ? t.files(product.files.length)
                    : t.noFiles}
            </p>
            <button
              type="button"
              className="btn small"
              aria-label={`${product.name}: ${t.productEdit}`}
              onClick={() => open({ kind: 'product', id: product.id })}
            >
              <Icon name="edit" size={16} />
              {t.productEdit}
            </button>
          </div>
        ))}
      </div>
      <More label={t.empty.product[2]!} onClick={add} />
    </>
  );
}

export const accessOf = (post: { access: { kind: string; available_from?: string | null }[] }) => {
  const kinds = post.access.filter((a) => !opensLater(a)).map((a) => a.kind);
  return (['public', 'follower', 'tier'] as const).find((kind) => kinds.includes(kind)) ?? 'purchase';
};

export function Posts() {
  const messages = useMessages();
  const t = messages.area;
  const locale = useLocale();
  const { data, open, refresh } = useArea();
  const { run } = useAction();
  if (!data.features.some((f) => f.key === 'posts' && f.enabled)) {
    return (
      <Blank
        text={t.empty.postsOff}
        onClick={() =>
          run('posts', async () => {
            await api('PATCH', '/creators/me/features/posts', { enabled: true });
            refresh();
          })
        }
      />
    );
  }
  if (!data.posts.length) return <Blank text={t.empty.posts} onClick={() => open({ kind: 'post' })} />;
  // Wie auf der öffentlichen Seite, nur bleibt der Titel hier immer lesbar.
  const { post_display: display } = data.theme;
  const feed = display.view === 'feed';
  const shown: PostDisplay = { ...display, title: display.title === 'hidden' ? 'over' : display.title };
  const below = titlePlace(shown) === 'below';
  const shows = (detail: PostDetail) => display.details.includes(detail);
  return (
    <>
      <PostTiles display={shown}>
        {data.posts.map((post) => {
          const media = post.media.map((m) => ({ ...m.media, cover_media_id: m.cover_media_id }));
          const image = firstImage(media);
          const access = accessOf(post);
          const draft = post.status === 'draft';
          return (
            <button
              type="button"
              className="post"
              key={post.id}
              style={tileStyle(shapeOf(media.find((m) => m.id === image)))}
              onClick={() => open({ kind: 'post', id: post.id })}
            >
              {feed && (
                <span className="feed-head">
                  <FeedHead by={data.creator}>
                    {post.published_at && timeAgo(post.published_at, 'Europe/Zurich', locale)}
                  </FeedHead>
                </span>
              )}
              <TileBody
                image={image && mediaPath(image)}
                type={post.type}
                kind={shows('type') ? messages.postDisplay.kinds[post.type] : undefined}
                fact={postFact({ ...post, media }, messages, locale)}
              >
                <TileText
                  by={shows('author') && !feed ? data.creator : undefined}
                  at={shows('date') && !feed ? post.published_at : null}
                  pinned={post.pinned}
                  title={post.title || t.untitled}
                  text={shows('excerpt') && below ? opening(post) : null}
                  tags={shows('tags') && below ? post.tags : []}
                  reactions={shows('reactions') ? post.counts?.likes : 0}
                  comments={shows('comments') ? post.counts?.comments : 0}
                  end={
                    <span className="post-state">
                      {draft && <span className="tag warn">{t.isDraft}</span>}
                      {post.status === 'scheduled' && (
                        <span className="tag plan">{messages.studio.tag.scheduled}</span>
                      )}{' '}
                      {t.studioView.access[access]}
                      {!draft &&
                        access === 'tier' &&
                        !data.state.paid_offers_visible &&
                        ` · ${t.waitsForPayout}`}
                    </span>
                  }
                  t={messages}
                  locale={locale}
                />
              </TileBody>
            </button>
          );
        })}
      </PostTiles>
      <div className="more-row">
        <More label={t.morePost} onClick={() => open({ kind: 'post' })} />
        <Link className="btn small more" href="/studio/beitragsansicht">
          <Icon name="art" size={16} />
          {messages.postDisplay.adjust}
        </Link>
      </div>
    </>
  );
}

function Events({ section, onChange, onDone }: Props) {
  const t = useMessages().area;
  const locale = useLocale();
  const items = (section.content.items ?? []) as PageEvent[];
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [errors, setErrors] = useState<{ title?: string; date?: string }>({});
  const add = () => {
    setTitle('');
    setDate('');
    setErrors({});
    setAdding(true);
  };
  return (
    <>
      {items.length ? (
        <ul className="rows">
          {items.map((item, i) => (
            <li key={i} className="between">
              <div>
                <strong>{item.title}</strong>
                <small>{eventDate(item.date, locale)}</small>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label={t.remove(item.title)}
                onClick={() => {
                  onChange({ items: items.filter((x) => x !== item) });
                  onDone();
                }}
              >
                <Icon name="trash" size={18} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Blank text={t.empty.events} onClick={add} />
      )}
      {items.length > 0 && items.length < EVENTS_MAX && <More label={t.moreEvent} onClick={add} />}
      {adding && (
        <FormSheet
          title={t.empty.events[2]!}
          action={t.save}
          pending={false}
          error=""
          onClose={() => setAdding(false)}
          onSubmit={() => {
            const missing = {
              ...(!title.trim() && { title: t.eventTitleMissing }),
              ...(!date && { date: t.eventDateMissing }),
            };
            setErrors(missing);
            if (missing.title || missing.date) {
              document.getElementById(missing.title ? 'event-title' : 'event-date')?.focus();
              return;
            }
            const next = [...items, { title: title.trim(), date }];
            onChange({ items: next.sort((a, b) => a.date.localeCompare(b.date)) });
            setAdding(false);
          }}
        >
          <div className="field">
            <label htmlFor="event-title">{t.eventTitle}</label>
            <input
              id="event-title"
              maxLength={120}
              value={title}
              onChange={({ target }) => setTitle(target.value)}
              aria-invalid={Boolean(errors.title)}
              aria-describedby="event-title-error"
            />
            <p className="err" id="event-title-error">
              {errors.title}
            </p>
          </div>
          <div className="field">
            <label htmlFor="event-date">{t.eventDate}</label>
            <input
              id="event-date"
              type="date"
              value={date}
              onChange={({ target }) => setDate(target.value)}
              aria-invalid={Boolean(errors.date)}
              aria-describedby="event-date-error"
            />
            <p className="err" id="event-date-error">
              {errors.date}
            </p>
          </div>
        </FormSheet>
      )}
    </>
  );
}

function Faq({ section, onChange, onDone }: Props) {
  const t = useMessages().area;
  const items = (section.content.items ?? []) as Question[];
  const focusOnInsert = useFocusOnInsert();
  const add = () => {
    focusOnInsert(`question-${items.length}`);
    onChange({ items: [...items, { question: '', answer: '' }] });
  };
  const edit = (index: number, part: Partial<Question>) =>
    onChange({ items: items.map((item, i) => (i === index ? { ...item, ...part } : item)) });
  if (!items.length) return <Blank text={t.empty.faq} onClick={add} />;
  return (
    <>
      <ul className="rows">
        {items.map((item, i) => (
          <li key={i} className="faq-edit">
            <div>
              <Editable
                id={`question-${i}`}
                className="question"
                value={item.question}
                label={`${t.question} ${i + 1}`}
                placeholder={t.question}
                max={200}
                onChange={(question) => edit(i, { question })}
                onDone={onDone}
              />
              <Editable
                value={item.answer}
                label={`${t.answer} ${i + 1}`}
                placeholder={t.answer}
                max={2000}
                lines
                onChange={(answer) => edit(i, { answer })}
                onDone={onDone}
              />
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label={t.remove(item.question || `${t.question} ${i + 1}`)}
              onClick={() => {
                onChange({ items: items.filter((_, j) => j !== i) });
                onDone();
              }}
            >
              <Icon name="trash" size={18} />
            </button>
          </li>
        ))}
      </ul>
      {items.length < FAQ_MAX && <More label={t.moreFaq} onClick={add} />}
    </>
  );
}
