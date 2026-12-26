'use client';
import {
  BOOKING_AHEAD,
  BOOKING_DEFAULTS,
  BOOKING_GAPS,
  BOOKING_MINUTES,
  BOOKING_NOTICE,
  HOURS_MAX,
  WEEKDAYS,
} from '@aera/core/booking';
import {
  ATTENTION,
  DATES_MAX,
  embedOf,
  FOLDER_MAX,
  QUOTES_MAX,
  LINK_CODE_MAX,
  LINK_LAYOUTS,
  LINK_NOTE_MAX,
  LINK_TEXT_MAX,
  LINK_TITLE_MAX,
  LOCKS,
  NETWORK_KEYS,
  networkOf,
  NETWORKS,
  PICTURE_LAYOUTS,
  PICTURES_MAX,
  QUESTION_MAX,
  QUESTIONS_MAX,
  SOCIALS_MAX,
  socialUrl,
  type Network,
} from '@aera/core/link-page';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import { FAQ_MAX, webAddress } from '@aera/core/page';
import { useId, useRef, useState } from 'react';
import { imagePath } from '@/lib/images';
import { itemComplete, toContent, type Draft, type DraftBlock, type DraftItem } from '@/lib/link-blocks';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useUpload } from '../use-upload';
import { Toggle } from './toggle';
import { BlockPicture, Choice, Field, Moment, uploaded } from './links-fields';

export type DraftChange = Partial<Draft> | ((current: Draft) => Partial<Draft>);

interface Props {
  block: DraftBlock;
  /** Eben hinzugefügt: Die Eingabe beginnt im ersten Feld. */
  fresh: boolean;
  onChange: (change: DraftChange) => void;
  /** Macht aus einem Player, den wir nicht kennen, einen gewöhnlichen Link. */
  onLink: () => void;
}
const pick = <K extends string>(keys: readonly K[], names: Record<K, string>) =>
  Object.fromEntries(keys.map((key) => [key, names[key]])) as Record<K, string>;
const ADDRESS = { inputMode: 'url', autoCapitalize: 'none', spellCheck: false, maxLength: 2000 } as const;

/** Felder eines Bausteins, je nach seiner Art. Gesichert wird jeder vollständige Stand. */
export function BlockForm({ block, fresh, onChange, onLink }: Props) {
  const { linkStudio: t } = useMessages();
  const { kind, draft } = block;

  const title = (missing?: string) => (
    <Field
      label={missing ? t.title : t.titleOptional}
      value={draft.title}
      maxLength={LINK_TITLE_MAX}
      autoFocus={fresh && Boolean(missing)}
      error={!draft.title?.trim() && missing}
      onChange={(value) => onChange({ title: value })}
    />
  );
  const note = (
    <Field
      label={t.note}
      value={draft.note}
      maxLength={LINK_NOTE_MAX}
      onChange={(value) => onChange({ note: value })}
    />
  );
  const url = (optional = false) => (
    <AddressField
      label={optional ? t.urlOptional : t.url}
      value={draft.url}
      optional={optional}
      onChange={(value) => onChange({ url: value })}
    />
  );

  return (
    <>
      {(kind === 'link' || kind === 'spotlight') && (
        <>
          {title(t.titleMissing)}
          {url()}
          {note}
          <fieldset>
            <legend>{t.picture}</legend>
            <BlockPicture
              image={draft.image}
              onChange={(image) => onChange({ image, image_media_id: image?.media_id })}
            />
          </fieldset>
          {kind === 'spotlight' ? (
            <Field
              label={t.hub.label}
              maxLength={40}
              value={draft.label}
              placeholder={t.hub.visit}
              onChange={(label) => onChange({ label })}
            />
          ) : (
            <>
              <Choice
                title={t.layout}
                options={pick(LINK_LAYOUTS, t.layouts)}
                value={(draft.layout ?? 'row') as (typeof LINK_LAYOUTS)[number]}
                onChange={(layout) => onChange({ layout: layout === 'row' ? undefined : layout })}
              />
              <Choice
                title={t.attention}
                options={{ none: t.attentions.none, ...pick(ATTENTION, t.attentions) }}
                value={(draft.attention ?? 'none') as keyof typeof t.attentions}
                onChange={(value) => onChange({ attention: value === 'none' ? undefined : value })}
              />
              <Choice
                title={t.lock}
                options={{ none: t.locks.none, ...pick(LOCKS, t.locks) }}
                value={(draft.lock ?? 'none') as keyof typeof t.locks}
                hint={t.lockTexts[(draft.lock ?? 'none') as keyof typeof t.locks]}
                onChange={(value) => onChange({ lock: value === 'none' ? undefined : value })}
              />
              {draft.lock === 'code' && (
                <Field
                  label={t.codeField}
                  value={draft.code}
                  maxLength={LINK_CODE_MAX}
                  autoCapitalize="none"
                  autoComplete="off"
                  spellCheck={false}
                  error={!draft.code?.trim() && t.codeMissing}
                  onChange={(code) => onChange({ code })}
                />
              )}
            </>
          )}
        </>
      )}
      {kind === 'folder' && (
        <>
          {title(t.titleMissing)}
          <Items
            kind={kind}
            items={draft.items ?? []}
            max={FOLDER_MAX}
            blank={() => ({ id: crypto.randomUUID() })}
            add={t.hub.addLink}
            onChange={onChange}
          >
            {(item, edit, isNew) => (
              <>
                <Field
                  label={t.hub.linkTitle}
                  autoFocus={isNew}
                  maxLength={LINK_TITLE_MAX}
                  value={item.title as string}
                  onChange={(title) => edit({ title })}
                />
                <AddressField
                  label={t.url}
                  optional={false}
                  value={item.url as string}
                  onChange={(url) => edit({ url })}
                />
                <Field
                  label={t.note}
                  maxLength={LINK_NOTE_MAX}
                  value={item.note as string}
                  onChange={(note) => edit({ note })}
                />
              </>
            )}
          </Items>
        </>
      )}
      {kind === 'quotes' && (
        <>
          {title()}
          <Items
            kind={kind}
            items={draft.items ?? []}
            max={QUOTES_MAX}
            blank={{}}
            add={t.hub.addQuote}
            onChange={onChange}
          >
            {(item, edit, isNew) => (
              <>
                <Field
                  label={t.hub.quote}
                  lines={3}
                  maxLength={500}
                  autoFocus={isNew}
                  value={item.quote as string}
                  onChange={(quote) => edit({ quote })}
                />
                <Field
                  label={t.hub.author}
                  maxLength={80}
                  value={item.author as string}
                  onChange={(author) => edit({ author })}
                />
              </>
            )}
          </Items>
        </>
      )}
      {kind === 'compare' && (
        <>
          {title()}
          <div className="two">
            {[t.hub.before, t.hub.after].map((label, index) => {
              const item = draft.items?.[index] ?? {};
              // Die beiden Uploads können in beliebiger Reihenfolge fertig werden.
              const edit = (change: DraftItem) =>
                onChange(({ items = [] }) => ({
                  items: [0, 1].map((i) => (i === index ? { ...items[i], ...change } : (items[i] ?? {}))),
                }));
              return (
                <fieldset className="stack" key={label}>
                  <legend>{label}</legend>
                  <BlockPicture
                    image={typeof item.image === 'string' ? null : item.image}
                    onChange={(image) => edit({ image, image_media_id: image?.media_id })}
                  />
                  <Field
                    label={t.alt}
                    value={item.alt as string}
                    maxLength={200}
                    onChange={(alt) => edit({ alt })}
                  />
                </fieldset>
              );
            })}
          </div>
        </>
      )}
      {kind === 'heading' && title(t.titleMissing)}
      {kind === 'text' && (
        <Field
          label={t.body}
          value={draft.text}
          lines={4}
          maxLength={LINK_TEXT_MAX}
          autoFocus={fresh}
          error={!draft.text?.trim() && t.bodyMissing}
          onChange={(text) => onChange({ text })}
        />
      )}
      {kind === 'embed' && (
        <>
          <Field
            label={t.url}
            value={draft.url}
            {...ADDRESS}
            placeholder={t.pastePlaceholder}
            autoFocus={fresh && !draft.url}
            hint={t.embedPrivacy}
            error={!embedOf(draft.url ?? '') && t.embedWrong}
            onChange={(value) => onChange({ url: value })}
            onDone={() => onChange({ url: webAddress(draft.url ?? '') ?? draft.url })}
          />
          {draft.url && webAddress(draft.url) && !embedOf(draft.url) && (
            <button type="button" className="btn small" onClick={onLink}>
              {t.embedAsLink}
            </button>
          )}
          {title()}
        </>
      )}
      {kind === 'socials' && <Socials items={draft.items ?? []} fresh={fresh} onChange={onChange} />}
      {kind === 'pictures' && (
        <>
          <Choice
            title={t.layout}
            options={pick(PICTURE_LAYOUTS, t.pictureLayouts)}
            value={(draft.layout ?? 'full') as (typeof PICTURE_LAYOUTS)[number]}
            onChange={(layout) => onChange({ layout: layout === 'full' ? undefined : layout })}
          />
          <Pictures items={draft.items ?? []} onChange={onChange} />
        </>
      )}
      {kind === 'follow' && (
        <>
          {title()}
          {note}
        </>
      )}
      {(kind === 'offers' || kind === 'posts') && title()}
      {kind === 'dates' && (
        <>
          {title()}
          <Items
            kind={kind}
            items={draft.items ?? []}
            max={DATES_MAX}
            add={t.dateAdd}
            blank={{ title: '', date: '' }}
            onChange={onChange}
          >
            {(item, edit, isNew) => (
              <>
                <Field
                  label={t.dateTitle}
                  value={item.title as string}
                  maxLength={120}
                  autoFocus={isNew}
                  onChange={(value) => edit({ title: value })}
                />
                <div className="two">
                  <Field
                    label={t.day}
                    type="date"
                    value={item.date as string}
                    error={!itemComplete(kind, { title: item.title, date: item.date }) && t.dateWrong}
                    onChange={(value) => edit({ date: value })}
                  />
                  <Field
                    label={t.place}
                    value={item.place as string}
                    maxLength={120}
                    onChange={(value) => edit({ place: value })}
                  />
                </div>
                <AddressField
                  label={t.urlOptional}
                  value={item.url as string}
                  optional
                  onChange={(value) => edit({ url: value })}
                />
              </>
            )}
          </Items>
        </>
      )}
      {kind === 'faq' && (
        <>
          {title()}
          <Items
            kind={kind}
            items={draft.items ?? []}
            max={FAQ_MAX}
            add={t.faqAdd}
            blank={{ question: '', answer: '' }}
            onChange={onChange}
          >
            {(item, edit, isNew) => (
              <>
                <Field
                  label={t.question}
                  value={item.question as string}
                  maxLength={200}
                  autoFocus={isNew}
                  onChange={(value) => edit({ question: value })}
                />
                <Field
                  label={t.answer}
                  value={item.answer as string}
                  lines={3}
                  maxLength={2000}
                  onChange={(value) => edit({ answer: value })}
                />
              </>
            )}
          </Items>
        </>
      )}
      {kind === 'countdown' && (
        <>
          {title(t.titleMissing)}
          <Moment name={t.at} value={draft.at as string | undefined} onChange={(at) => onChange({ at })} />
          {!draft.at && <p className="sub">{t.atMissing}</p>}
          <Zone />
          {url(true)}
        </>
      )}
      {kind === 'code' && (
        <>
          {title(t.titleMissing)}
          <Field
            label={t.discount}
            value={draft.code}
            maxLength={LINK_CODE_MAX}
            autoComplete="off"
            spellCheck={false}
            error={!draft.code?.trim() && t.codeMissing}
            onChange={(code) => onChange({ code })}
          />
          {note}
          {url(true)}
        </>
      )}
      {kind === 'form' && (
        <>
          {title(t.titleMissing)}
          {note}
          <p className="sub">{t.formFields}</p>
          <Toggle
            title={t.formMessage}
            text={t.formMessageText}
            checked={!draft.no_message}
            onChange={(on) => onChange({ no_message: on ? undefined : true })}
          />
          <Toggle
            title={t.formPhone}
            text={t.formPhoneText}
            checked={Boolean(draft.ask_phone)}
            onChange={(on) => onChange({ ask_phone: on || undefined })}
          />
          <Items
            kind={kind}
            items={draft.items ?? []}
            max={QUESTIONS_MAX}
            add={t.formQuestionAdd}
            blank={{ question: '' }}
            onChange={onChange}
          >
            {(item, edit, isNew) => (
              <Field
                label={t.question}
                value={item.question as string}
                maxLength={QUESTION_MAX}
                placeholder={t.formQuestionHint}
                autoFocus={isNew}
                onChange={(value) => edit({ question: value })}
              />
            )}
          </Items>
        </>
      )}
      {kind === 'booking' && (
        <>
          {title(t.titleMissing)}
          {note}
          <Field
            label={t.bookingPlace}
            value={draft.place as string | undefined}
            maxLength={300}
            hint={t.bookingPlaceText}
            onChange={(place) => onChange({ place })}
          />
          <div className="two">
            {(
              [
                ['minutes', BOOKING_MINUTES, t.bookingMinutes],
                ['gap', BOOKING_GAPS, t.bookingGap],
                ['notice', BOOKING_NOTICE, t.bookingNotice],
                ['ahead', BOOKING_AHEAD, t.bookingAhead],
              ] as const
            ).map(([key, values, { label, value: name }]) => (
              <Select
                key={key}
                label={label}
                value={String(draft[key] ?? BOOKING_DEFAULTS[key])}
                options={values.map((value) => [String(value), name(value)])}
                onChange={(value) => onChange({ [key]: Number(value) })}
              />
            ))}
          </div>
          <h3>{t.bookingHours}</h3>
          <Items
            kind={kind}
            items={draft.items ?? []}
            max={HOURS_MAX}
            add={t.bookingHoursAdd}
            blank={{ weekday: '6', from: '09:00', to: '12:00' }}
            onChange={onChange}
          >
            {(item, edit) => (
              <div className="hours">
                <Select
                  label={t.bookingDay}
                  value={item.weekday as string}
                  options={WEEKDAYS.map((day, i) => [day, t.weekdays[i]!])}
                  onChange={(weekday) => edit({ weekday })}
                />
                <Field
                  label={t.from}
                  type="time"
                  value={item.from as string}
                  onChange={(from) => edit({ from })}
                />
                <Field
                  label={t.until}
                  type="time"
                  value={item.to as string}
                  error={!itemComplete(kind, item) && t.planWrong}
                  onChange={(to) => edit({ to })}
                />
              </div>
            )}
          </Items>
          <Zone />
          <h3>{t.bookingAway}</h3>
          <div className="two">
            <Field
              label={t.from}
              type="date"
              value={draft.away_from as string | undefined}
              onChange={(away_from) => onChange({ away_from })}
            />
            <Field
              label={t.until}
              type="date"
              value={draft.away_until as string | undefined}
              onChange={(away_until) => onChange({ away_until })}
            />
          </div>
        </>
      )}
      {kind === 'contact' && <Contact draft={draft} fresh={fresh} onChange={onChange} />}
      <Plan draft={draft} onChange={onChange} />
    </>
  );
}

/** Adresse, die beim Verlassen ihr «https://» bekommt. */
function AddressField({
  label,
  value = '',
  optional,
  onChange,
}: {
  label: string;
  value?: string;
  optional?: boolean;
  onChange: (value: string) => void;
}) {
  const t = useMessages().linkStudio;
  return (
    <Field
      label={label}
      value={value}
      {...ADDRESS}
      placeholder={t.pastePlaceholder}
      error={!(optional && !value.trim()) && !webAddress(value) && t.urlWrong}
      onChange={onChange}
      onDone={() => {
        const full = webAddress(value);
        if (full && full !== value) onChange(full);
      }}
    />
  );
}

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: (readonly [string, string])[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={({ target }) => onChange(target.value)}>
        {options.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}

function Zone() {
  const t = useMessages().linkStudio;
  return <p className="sub">{t.zone(useArea().data.user.time_zone)}</p>;
}

function Plan({ draft, onChange }: { draft: Draft; onChange: (change: Partial<Draft>) => void }) {
  const t = useMessages().linkStudio;
  const { from, until } = draft;
  return (
    <details className="utm" open={Boolean(from || until) || undefined}>
      <summary>{t.plan}</summary>
      <p className="sub">{t.planText}</p>
      <div className="stack">
        <Moment name={t.from} value={from} onChange={(at) => onChange({ from: at })} />
        <Moment name={t.until} value={until} end onChange={(at) => onChange({ until: at })} />
        <p className="err" role="alert">
          {from && until && until <= from && t.planWrong}
        </p>
        <Zone />
      </div>
    </details>
  );
}

/** Liste gleicher Einträge. Eine unvollständige Zeile bleibt stehen und erscheint noch nicht auf der Seite. */
function Items({
  kind,
  items,
  max,
  add,
  blank,
  onChange,
  children,
}: {
  kind: DraftBlock['kind'];
  items: DraftItem[];
  max: number;
  add: string;
  blank: DraftItem | (() => DraftItem);
  onChange: (change: Partial<Draft>) => void;
  children: (item: DraftItem, edit: (change: DraftItem) => void, isNew: boolean) => React.ReactNode;
}) {
  const { area, linkStudio: t } = useMessages();
  const button = useRef<HTMLButtonElement>(null);
  /** Zeilen behalten beim Umordnen ihre Felder. */
  const count = useRef(items.length);
  const [keys, setKeys] = useState(() => items.map((_, i) => i));
  const [added, setAdded] = useState<number | null>(null);
  const set = (next: DraftItem[], nextKeys = keys) => {
    setKeys(nextKeys);
    onChange({ items: next });
  };
  const moved = <T,>(list: T[], from: number, to: number) => {
    const next = [...list];
    next.splice(to, 0, ...next.splice(from, 1));
    return next;
  };
  const move = (from: number, to: number) =>
    to >= 0 && to < items.length && set(moved(items, from, to), moved(keys, from, to));
  return (
    <>
      {items.length > 0 && (
        <ol className="link-items">
          {items.map((item, i) => {
            const name = t.entry(i + 1);
            return (
              <li className="link-item" key={keys[i]} aria-label={name}>
                <div className="item-top">
                  <span>
                    {name}
                    {!itemComplete(kind, item) && ` · ${t.states.incomplete}`}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={area.up(name)}
                    aria-disabled={i === 0}
                    onClick={() => move(i, i - 1)}
                  >
                    <Icon name="up" size={18} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={area.down(name)}
                    aria-disabled={i === items.length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    <Icon name="down" size={18} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={area.remove(name)}
                    onClick={() => {
                      set(
                        items.filter((_, j) => j !== i),
                        keys.filter((_, j) => j !== i),
                      );
                      button.current?.focus();
                    }}
                  >
                    <Icon name="trash" size={18} />
                  </button>
                </div>
                {children(
                  item,
                  (change) => set(items.map((other, j) => (j === i ? { ...other, ...change } : other))),
                  added === keys[i],
                )}
              </li>
            );
          })}
        </ol>
      )}
      {items.length < max && (
        <button
          ref={button}
          type="button"
          className="btn small"
          onClick={() => {
            const key = count.current++;
            setAdded(key);
            set([...items, typeof blank === 'function' ? blank() : blank], [...keys, key]);
          }}
        >
          <Icon name="plus" size={16} />
          {add}
        </button>
      )}
    </>
  );
}

function Socials({
  items,
  fresh,
  onChange,
}: {
  items: DraftItem[];
  fresh: boolean;
  onChange: (change: Partial<Draft>) => void;
}) {
  const { linkStudio: t, linkSite } = useMessages();
  const id = useId();
  const used = items.map((item) => item.network);
  const next = NETWORK_KEYS.find((key) => !used.includes(key)) ?? 'website';
  const hint = (network: Network) =>
    network === 'email' || network === 'whatsapp'
      ? t.accountHints[network]
      : NETWORKS[network].base
        ? t.accountHints.name
        : t.accountHints.url;
  return (
    <Items
      kind="socials"
      items={items}
      max={SOCIALS_MAX}
      add={t.socialAdd}
      blank={{ network: next, url: '' }}
      onChange={onChange}
    >
      {(item, edit, isNew) => {
        const network = item.network as Network;
        const value = item.url as string;
        const field = `${id}-${items.indexOf(item)}`;
        return (
          <div className="two social">
            <div className="field">
              <label htmlFor={field}>{t.network}</label>
              <select id={field} value={network} onChange={({ target }) => edit({ network: target.value })}>
                {NETWORK_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {linkSite.networks[key]}
                  </option>
                ))}
              </select>
            </div>
            <Field
              label={t.account}
              value={value.replace(/^mailto:/, '')}
              {...ADDRESS}
              inputMode={network === 'email' ? 'email' : 'text'}
              autoFocus={isNew || (fresh && !value)}
              placeholder={hint(network)}
              error={!socialUrl(network, value) && t.accountWrong}
              onChange={(url) => {
                // Eine eingefügte Adresse nennt den Dienst selbst.
                const known = /^https?:|\//.test(url) ? networkOf(webAddress(url) ?? '') : null;
                edit({ url, ...(known && { network: known }) });
              }}
              onDone={() => {
                const full = socialUrl(network, value);
                if (full && full !== value) edit({ url: full });
              }}
            />
          </div>
        );
      }}
    </Items>
  );
}

function Pictures({ items, onChange }: { items: DraftItem[]; onChange: (change: Partial<Draft>) => void }) {
  const { area, linkStudio: t } = useMessages();
  const input = useRef<HTMLInputElement>(null);
  const picture = useUpload('public_image');
  /** Während des Hochladens kann sich die Liste ändern. */
  const latest = useRef(items);
  latest.current = items;
  const edit = (i: number, change: DraftItem) =>
    onChange({ items: items.map((item, j) => (j === i ? { ...item, ...change } : item)) });
  return (
    <>
      {items.length > 0 && (
        <ol className="link-items">
          {items.map((item, i) => {
            const image = item.image && typeof item.image === 'object' ? item.image : null;
            const name = `${t.picture} ${i + 1}`;
            return (
              <li className="link-item" key={item.image_media_id as string} aria-label={name}>
                <div className="item-top">
                  <span>{image && <img className="block-picture" src={imagePath(image)} alt={name} />}</span>
                  {([-1, 1] as const).map((step) => (
                    <button
                      key={step}
                      type="button"
                      className="icon-btn"
                      aria-label={step < 0 ? area.up(name) : area.down(name)}
                      aria-disabled={!items[i + step]}
                      onClick={() => {
                        if (!items[i + step]) return;
                        const next = [...items];
                        next.splice(i + step, 0, ...next.splice(i, 1));
                        onChange({ items: next });
                      }}
                    >
                      <Icon name={step < 0 ? 'up' : 'down'} size={18} />
                    </button>
                  ))}
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={area.remove(name)}
                    onClick={() => {
                      onChange({ items: items.filter((_, j) => j !== i) });
                      document.getElementById('link-pictures-add')?.focus();
                    }}
                  >
                    <Icon name="trash" size={18} />
                  </button>
                </div>
                <Field
                  label={t.alt}
                  value={item.alt as string}
                  maxLength={200}
                  onChange={(alt) => edit(i, { alt })}
                />
                <AddressField
                  label={t.urlOptional}
                  value={item.url as string}
                  optional
                  onChange={(url) => edit(i, { url })}
                />
              </li>
            );
          })}
        </ol>
      )}
      {items.length < PICTURES_MAX && (
        <button
          type="button"
          id="link-pictures-add"
          className="btn"
          aria-disabled={picture.busy}
          onClick={() => !picture.busy && input.current?.click()}
        >
          <Icon name="art" size={18} />
          {picture.busy ? area.uploading : t.pictureAdd}
        </button>
      )}
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept={IMAGE_TYPES.join(',')}
        data-testid="link-pictures"
        onChange={async ({ target }) => {
          const files = [...(target.files ?? [])].slice(0, PICTURES_MAX - items.length);
          target.value = '';
          for (const file of files) {
            if (!picture.valid(file)) return;
            const media = await picture.upload(file);
            if (!media) return;
            onChange({
              items: [
                ...latest.current,
                { image_media_id: media.id, image: uploaded(media.id), alt: '', url: '' },
              ],
            });
          }
        }}
      />
      <p className="err" role="alert">
        {picture.error}
      </p>
    </>
  );
}

function Contact({
  draft,
  fresh,
  onChange,
}: {
  draft: Draft;
  fresh: boolean;
  onChange: (change: Partial<Draft>) => void;
}) {
  const t = useMessages().linkStudio;
  const text = (key: string) => (draft[key] as string | undefined) ?? '';
  /** Ob dieses Feld allein stimmt; die übrigen prüfen sich selbst. */
  const right = (key: string) => !text(key).trim() || toContent('contact', { name: 'x', [key]: text(key) });
  return (
    <>
      <Field
        label={t.name}
        value={text('name')}
        maxLength={120}
        autoFocus={fresh}
        error={!text('name').trim() && t.nameMissing}
        onChange={(name) => onChange({ name })}
      />
      <Field
        label={t.phone}
        value={text('phone')}
        inputMode="tel"
        maxLength={30}
        error={!right('phone') && t.phoneWrong}
        onChange={(phone) => onChange({ phone })}
      />
      <Field
        label={t.email}
        value={text('email')}
        inputMode="email"
        autoCapitalize="none"
        maxLength={200}
        error={!right('email') && t.emailWrong}
        onChange={(email) => onChange({ email })}
      />
      <Field
        label={t.address}
        value={text('address')}
        lines={2}
        maxLength={300}
        onChange={(address) => onChange({ address })}
      />
      <p className="sub">{t.contactPublic}</p>
    </>
  );
}
