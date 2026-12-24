'use client';
import {
  ALERT_COUNT_MAX,
  ALERT_EVENTS,
  ALERT_NAME_MAX,
  ALERT_POSITIONS,
  ALERT_SECONDS,
  ALERT_TEXT_MAX,
  alertText,
  CHANNEL_ALERTS,
  countText,
  hasAmount,
  hasCount,
  type AlertDesign,
  type AlertEventKind,
} from '@aera/core/alerts';
import { PLATFORM_NAMES } from '@aera/core/channels';
import { IMAGE_TYPES, PRICE_MAX } from '@aera/core/onboarding';
import { AUDIO_TYPES } from '@aera/core/uploads';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { formatPrice, parsePrice, priceText } from '@/lib/money';
import type { AlertRule, AlertWidget } from '@/lib/types';
import { useArea } from '../area/area';
import { Sheet } from '../area/sheet';
import { ColorPicker } from '../color-picker';
import { useLocale, useMessages } from '../i18n';
import { useAction } from '../use-action';
import { useUpload } from '../use-upload';
import { AlertCard } from './alert-card';

const COLORS = { light: '#ffffff', dark: '#14161b' };
const BOX = '#14161b';
const fromChannel = (event: AlertEventKind) => (CHANNEL_ALERTS as readonly string[]).includes(event);
/** Platzhalter in der Sprache der Oberfläche. */
const WORDS = {
  de: { amount: 'betrag', platform: 'plattform', count: 'anzahl' },
  en: { amount: 'amount', platform: 'platform', count: 'count' },
};

type Draft = Omit<AlertRule, 'duration_ms' | 'min_amounts' | 'min_count'> & {
  seconds: string;
  /** Eingabe in der Währung des Creators. */
  minimum: string;
  count: string;
};
type Errors = Partial<Record<'template' | 'seconds' | 'minimum' | 'count', string>>;

/** Schaltflächen, von denen eine gewählt ist. */
function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [T, string][];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="field">
      <strong aria-hidden="true">{label}</strong>
      <div className="segments" role="group" aria-label={label}>
        {options.map(([key, name]) => (
          <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

export function AlertEditor({ widget }: { widget: AlertWidget }) {
  const messages = useMessages();
  const t = messages.alerts;
  const locale = useLocale();
  const { data, close, refresh, say } = useArea();
  const { run, pending, error } = useAction();
  const currency = data.creator.default_currency;
  const [name, setName] = useState(widget.name);
  const [design, setDesign] = useState(widget.design);
  const [rules, setRules] = useState(() =>
    widget.rules.map(({ duration_ms, min_amounts, min_count, ...rule }): Draft => {
      const least = min_amounts.find((m) => m.currency === currency);
      return {
        ...rule,
        seconds: String(duration_ms / 1000),
        minimum: least ? priceText(least.amount_minor) : '',
        count: min_count > 1 ? String(min_count) : '',
      };
    }),
  );
  const [shown, setShown] = useState<AlertEventKind>('tip');
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<{ name?: string } & Partial<Record<AlertEventKind, Errors>>>({});

  const look = (change: Partial<AlertDesign>) => {
    setDesign({ ...design, ...change });
    setDirty(true);
  };
  const edit = (event: AlertEventKind, change: Partial<Draft>) => {
    setRules((old) => old.map((rule) => (rule.event === event ? { ...rule, ...change } : rule)));
    setShown(event);
    setDirty(true);
    setErrors({});
  };

  function check({ event, message_template, seconds, minimum, count }: Draft): Errors {
    const time = Number(seconds.replace(',', '.'));
    const least = parsePrice(minimum);
    const amountWrong = minimum.trim() !== '' && (!least || least > PRICE_MAX);
    return {
      ...(!message_template.trim() && { template: t.templateMissing }),
      ...(!(time >= ALERT_SECONDS.min && time <= ALERT_SECONDS.max) && {
        seconds: t.secondsInvalid(ALERT_SECONDS.min, ALERT_SECONDS.max),
      }),
      ...(hasAmount(event) && amountWrong && { minimum: t.minimumInvalid }),
      ...(hasCount(event) &&
        !(/^\d*$/.test(count.trim()) && Number(count) <= ALERT_COUNT_MAX) && { count: t.countInvalid }),
    };
  }
  function submit() {
    // Ausgeschaltete Alerts zeigen ihre Felder nicht, darum behalten sie im Zweifel den alten Stand.
    const found = rules.map((rule) => [rule.event, rule.enabled ? check(rule) : {}] as const);
    const wrong = found.find(([, e]) => Object.keys(e).length);
    setErrors({ ...Object.fromEntries(found), ...(!name.trim() && { name: t.nameMissing }) });
    if (!name.trim()) return document.getElementById('alert-name')?.focus();
    if (wrong) return document.getElementById(`${wrong[0]}-${Object.keys(wrong[1])[0]}`)?.focus();
    void run('save', async () => {
      await api('PUT', `/alert-widgets/${widget.id}`, {
        name: name.trim(),
        design,
        rules: rules.map(({ seconds, minimum, count, ...rule }) => {
          const old = widget.rules.find((r) => r.event === rule.event)!;
          if (!rule.enabled) return { ...old, enabled: false };
          const least = parsePrice(minimum);
          return {
            ...rule,
            duration_ms: Math.round(Number(seconds.replace(',', '.')) * 1000),
            min_amounts: [
              ...old.min_amounts.filter((m) => m.currency !== currency),
              ...(least ? [{ currency, amount_minor: least }] : []),
            ],
            min_count: Number(count) || 1,
          };
        }),
      });
      close();
      refresh();
      say(messages.area.saved);
    });
  }

  const preview = rules.find((rule) => rule.event === shown)!;
  return (
    <Sheet
      title={t.editTitle}
      dirty={dirty}
      onSubmit={submit}
      side={
        <>
          <div className="field">
            <label htmlFor="alert-shown">{t.preview}</label>
            <select
              id="alert-shown"
              value={shown}
              onChange={({ target }) => setShown(target.value as AlertEventKind)}
            >
              {ALERT_EVENTS.map((event) => (
                <option key={event} value={event}>
                  {t.events[event]}
                </option>
              ))}
            </select>
          </div>
          <div className="alert-preview">
            <AlertCard
              text={alertText(preview.message_template, locale, {
                name: 'Noa',
                amount: formatPrice(500, currency),
                platform: PLATFORM_NAMES.twitch,
                count: countText(shown, shown === 'channel_cheer' ? 100 : 5, 'twitch', locale),
              })}
              message={shown === 'tip' && design.show_message ? t.exampleMessage : null}
              image={preview.image_media_id && `/v1/images/${preview.image_media_id}/display`}
              design={design}
            />
          </div>
        </>
      }
      footer={
        <>
          <p className="err" role="alert">
            {error}
          </p>
          <button className="btn primary" aria-disabled={pending !== null}>
            {messages.area.save}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="alert-name">{t.name}</label>
        <input
          id="alert-name"
          maxLength={ALERT_NAME_MAX}
          autoComplete="off"
          value={name}
          onChange={({ target }) => {
            setName(target.value);
            setDirty(true);
            setErrors({});
          }}
          aria-invalid={Boolean(errors.name)}
          aria-describedby="alert-name-error"
        />
        <p className="err" id="alert-name-error">
          {errors.name}
        </p>
      </div>

      <section className="stack" aria-label={t.look}>
        <h3>{t.look}</h3>
        <Segments
          label={t.position}
          options={ALERT_POSITIONS.map((key) => [key, t.positions[key]])}
          value={design.position}
          onChange={(position) => look({ position })}
        />
        <Segments
          label={t.text}
          options={[
            ['light', t.texts.light],
            ['dark', t.texts.dark],
          ]}
          value={design.color === COLORS.light ? 'light' : 'dark'}
          onChange={(key) => look({ color: COLORS[key] })}
        />
        <label className="switch-row">
          <span>
            <strong>{t.box}</strong>
            <small>{t.boxHint}</small>
          </span>
          <input
            className="switch"
            type="checkbox"
            role="switch"
            checked={design.background !== null}
            onChange={({ target }) => look({ background: target.checked ? BOX : null })}
          />
        </label>
        {design.background !== null && (
          <div className="field" role="group" aria-label={t.boxColor}>
            <strong aria-hidden="true">{t.boxColor}</strong>
            <ColorPicker value={design.background} onChange={(background) => look({ background })} />
          </div>
        )}
        <label className="switch-row">
          <span>
            <strong>{t.showMessage}</strong>
            <small>{t.showMessageHint}</small>
          </span>
          <input
            className="switch"
            type="checkbox"
            role="switch"
            checked={design.show_message}
            onChange={({ target }) => look({ show_message: target.checked })}
          />
        </label>
        <div className="field">
          <label htmlFor="alert-volume">
            {t.volume}: {design.volume} %
          </label>
          <input
            id="alert-volume"
            type="range"
            min={0}
            max={100}
            step={5}
            value={design.volume}
            onChange={({ target }) => look({ volume: Number(target.value) })}
          />
        </div>
      </section>

      {rules.map((rule) => (
        <RuleFields
          key={rule.event}
          rule={rule}
          currency={currency}
          errors={errors[rule.event] ?? {}}
          onChange={(change) => edit(rule.event, change)}
        />
      ))}
    </Sheet>
  );
}

function RuleFields({
  rule,
  currency,
  errors,
  onChange,
}: {
  rule: Draft;
  currency: string;
  errors: Errors;
  onChange: (change: Partial<Draft>) => void;
}) {
  const t = useMessages().alerts;
  const locale = useLocale();
  const words = WORDS[locale];
  const { event } = rule;
  const placeholders = [
    'name',
    ...(hasAmount(event) ? [words.amount] : []),
    ...(fromChannel(event) ? [words.platform] : []),
    ...(hasCount(event) ? [words.count] : []),
  ].map((word) => `{${word}}`);
  const image = useUpload('public_image');
  const sound = useUpload('alert_sound');
  const imageInput = useRef<HTMLInputElement>(null);
  const soundInput = useRef<HTMLInputElement>(null);
  const field = (key: keyof Errors, label: string, hint: string, input: React.ReactNode) => (
    <div className="field">
      <label htmlFor={`${event}-${key}`}>{label}</label>
      {input}
      {hint && <small id={`${event}-${key}-hint`}>{hint}</small>}
      <p className="err" id={`${event}-${key}-error`}>
        {errors[key]}
      </p>
    </div>
  );
  const shared = (key: keyof Errors) => ({
    id: `${event}-${key}`,
    autoComplete: 'off',
    'aria-invalid': Boolean(errors[key]),
    'aria-describedby': `${event}-${key}-hint ${event}-${key}-error`,
  });
  return (
    <section className="stack alert-rule" aria-label={t.events[event]}>
      <label className="switch-row">
        <span>
          <h3>{t.events[event]}</h3>
          <small>{fromChannel(event) ? t.channelHint : t.on}</small>
        </span>
        <input
          className="switch"
          type="checkbox"
          role="switch"
          checked={rule.enabled}
          onChange={({ target }) => onChange({ enabled: target.checked })}
        />
      </label>
      {rule.enabled && (
        <>
          {field(
            'template',
            t.template,
            t.templateHint(new Intl.ListFormat(locale).format(placeholders)),
            <input
              {...shared('template')}
              maxLength={ALERT_TEXT_MAX}
              value={rule.message_template}
              onChange={({ target }) => onChange({ message_template: target.value })}
            />,
          )}
          <div className="alert-pair">
            {hasAmount(event) &&
              field(
                'minimum',
                t.minimum,
                t.minimumHint,
                <span className="affix">
                  <span className="before">{currency}</span>
                  <input
                    {...shared('minimum')}
                    inputMode="decimal"
                    value={rule.minimum}
                    onChange={({ target }) => onChange({ minimum: target.value })}
                  />
                </span>,
              )}
            {hasCount(event) &&
              field(
                'count',
                t.count,
                t.minimumHint,
                <input
                  {...shared('count')}
                  inputMode="numeric"
                  value={rule.count}
                  onChange={({ target }) => onChange({ count: target.value })}
                />,
              )}
            {field(
              'seconds',
              t.seconds,
              '',
              <input
                {...shared('seconds')}
                inputMode="decimal"
                value={rule.seconds}
                onChange={({ target }) => onChange({ seconds: target.value })}
              />,
            )}
          </div>
          <div className="between">
            <span>
              <strong>{t.image}</strong>
            </span>
            <span className="actions">
              {rule.image_media_id && (
                <button
                  type="button"
                  className="btn small"
                  onClick={() => onChange({ image_media_id: null })}
                >
                  {t.imageRemove}
                </button>
              )}
              <button
                type="button"
                className="btn small"
                aria-disabled={image.busy}
                onClick={() => !image.busy && imageInput.current?.click()}
              >
                {t.imageAdd}
              </button>
            </span>
          </div>
          <div className="between">
            <span>
              <strong>{t.sound}</strong>
              <small>{rule.sound_media_id ? t.soundOwn : t.soundDefault}</small>
            </span>
            <span className="actions">
              {rule.sound_media_id && (
                <button
                  type="button"
                  className="btn small"
                  onClick={() => onChange({ sound_media_id: null })}
                >
                  {t.soundRemove}
                </button>
              )}
              <button
                type="button"
                className="btn small"
                aria-disabled={sound.busy}
                onClick={() => !sound.busy && soundInput.current?.click()}
              >
                {t.soundAdd}
              </button>
            </span>
          </div>
          <p role="status" className={image.error || sound.error ? 'err' : 'sub'}>
            {image.error || sound.error || (image.busy || sound.busy ? t.uploading : '')}
          </p>
          <input
            ref={imageInput}
            type="file"
            hidden
            accept={IMAGE_TYPES.join(',')}
            data-testid={`${event}-image`}
            onChange={async ({ target }) => {
              const file = target.files?.[0];
              target.value = '';
              if (!file || !image.valid(file)) return;
              const media = await image.upload(file);
              if (media) onChange({ image_media_id: media.id });
            }}
          />
          <input
            ref={soundInput}
            type="file"
            hidden
            accept={AUDIO_TYPES.join(',')}
            data-testid={`${event}-sound`}
            onChange={async ({ target }) => {
              const file = target.files?.[0];
              target.value = '';
              if (!file || !sound.valid(file, 'audio')) return;
              const media = await sound.upload(file, 'audio');
              if (media) onChange({ sound_media_id: media.id });
            }}
          />
        </>
      )}
    </section>
  );
}
