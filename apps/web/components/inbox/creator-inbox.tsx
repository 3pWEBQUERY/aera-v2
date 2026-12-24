'use client';
import { MESSAGE_MAX, MESSAGE_TEMPLATE_TITLE_MAX } from '@aera/core/inbox';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { parsePrice, priceText } from '@/lib/money';
import { announce } from '@/lib/realtime';
import type {
  Conversation,
  ConversationFan,
  InboxSettings,
  Message,
  MessageTemplate,
  Page,
} from '@/lib/types';
import { useArea } from '../area/area';
import { Menu } from '../area/menu';
import { PriceField } from '../area/offer-editors';
import { inRange } from '../area/price-range';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { FanInfo, useStanding } from './fan-info';
import { useOther } from './inbox';
import { Thread } from './thread';

/** Regeln und Vorlagen über der Liste. */
export function InboxTools({
  settings,
  templates,
}: {
  settings: InboxSettings;
  templates: MessageTemplate[];
}) {
  const t = useMessages().inbox;
  const { team } = useArea().data.user;
  const [open, setOpen] = useState<'rules' | 'templates' | null>(null);
  return (
    <div className="inbox-tools">
      {!team && (
        <button type="button" className="btn small" onClick={() => setOpen('rules')}>
          {t.rulesShort}
        </button>
      )}
      <button type="button" className="btn small" onClick={() => setOpen('templates')}>
        {t.templates}
      </button>
      {open === 'rules' && <Rules settings={settings} onClose={() => setOpen(null)} />}
      {open === 'templates' && <Templates templates={templates} onClose={() => setOpen(null)} />}
    </div>
  );
}

const RULES = ['everyone', 'followers', 'members', 'nobody'] as const;

const DAYS = [1, 2, 3, 5, 7, 14, 30];

/** Ob auf der Seite jemand Mitglied werden kann. */
function useJoinable() {
  const { tiers, payout, features } = useArea().data;
  return (
    tiers.some((tier) => tier.status === 'published') &&
    payout.status === 'active' &&
    features.some((f) => f.key === 'memberships' && f.enabled)
  );
}

/** Leeres Postfach: wer schreiben kann, und ob es überhaupt jemand kann. */
export function WhoCanWrite({ settings }: { settings: InboxSettings }) {
  const t = useMessages().inbox;
  const dead = !useJoinable() && settings.who_can_write === 'members';
  return (
    <p>
      {t.who[settings.who_can_write]} {dead && t.noTiers}
    </p>
  );
}

/** Wer dem Creator schreiben darf (D-1), und was eine bezahlte Nachricht kostet (D-2). */
export function Rules({ settings, onClose }: { settings: InboxSettings; onClose: () => void }) {
  const { inbox: t, area, onboarding } = useMessages();
  const { data, say, refresh } = useArea();
  const { run, pending, error } = useAction();
  const currency = data.creator.default_currency;
  const joinable = useJoinable();
  const minor = data.guardian !== 'not_required';
  // «Nur bezahlt» heisst: Kostenlos schreibt niemand.
  const [who, setWho] = useState(settings.who_can_write === 'paid_only' ? 'nobody' : settings.who_can_write);
  const [paid, setPaid] = useState(settings.paid_messages_enabled);
  const [days, setDays] = useState(settings.reply_deadline_days);
  const own = settings.prices.find((price) => price.currency === currency);
  const [price, setPrice] = useState(own ? priceText(own.amount_minor) : '');
  const [invalid, setInvalid] = useState(false);
  const save = () => {
    const amount = parsePrice(price);
    if (paid && !inRange(amount)) {
      setInvalid(true);
      return document.getElementById('message-price')?.focus();
    }
    void run('save', async () => {
      await api('PUT', '/inbox/settings', {
        who_can_write: paid && who === 'nobody' ? 'paid_only' : who,
        paid_messages_enabled: paid,
        reply_deadline_days: days,
        prices: [
          ...settings.prices.filter((p) => p.currency !== currency),
          ...(inRange(amount) ? [{ currency, amount_minor: amount }] : []),
        ],
      });
      onClose();
      refresh();
      say(area.saved);
    });
  };
  return (
    <Dialog title={t.rules} onClose={onClose}>
      <fieldset>
        <legend className="vh">{t.rules}</legend>
        <div className="stack">
          {RULES.map((key) => (
            <label key={key} className="check boxed">
              <input type="radio" name="who" checked={who === key} onChange={() => setWho(key)} />
              <span>
                <strong>{t.rule[key][0]}</strong>
                <small>
                  {t.rule[key][1]}
                  {key === 'members' && !joinable && <>. {t.noTiers}</>}
                </small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {minor ? (
        <p className="sub">{t.paidMinor}</p>
      ) : (
        <label className="check">
          <input type="checkbox" checked={paid} onChange={({ target }) => setPaid(target.checked)} />
          <span>
            <strong>{t.paidOn}</strong>
            <small>
              {t.paidOnText} {data.payout.status !== 'active' && t.paidPayout}
            </small>
          </span>
        </label>
      )}
      {paid && !minor && (
        <>
          <PriceField
            id="message-price"
            label={t.paidPrice}
            currency={currency}
            value={price}
            error={invalid ? onboarding.priceInvalid : undefined}
            onChange={(value) => {
              setPrice(value);
              setInvalid(false);
            }}
          />
          <div className="field">
            <label htmlFor="message-days">{t.paidDays}</label>
            <select
              id="message-days"
              value={days}
              aria-describedby="message-days-hint"
              onChange={({ target }) => setDays(Number(target.value))}
            >
              {[...new Set([...DAYS, days])]
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    {t.paidDaysOption(n)}
                  </option>
                ))}
            </select>
            <small id="message-days-hint">{t.paidDaysText}</small>
          </div>
        </>
      )}
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          {area.cancel}
        </button>
        <button type="button" className="btn primary" aria-disabled={pending !== null} onClick={save}>
          {area.save}
        </button>
      </div>
    </Dialog>
  );
}

/** Vorlagen und Schnellantworten verwalten (D-4). */
function Templates({ templates, onClose }: { templates: MessageTemplate[]; onClose: () => void }) {
  const { inbox: t, area } = useMessages();
  const { refresh } = useArea();
  const { run, pending, error } = useAction();
  const [edited, setEdited] = useState<MessageTemplate | 'new' | null>(null);
  if (edited)
    return (
      <TemplateForm key="form" template={edited === 'new' ? null : edited} onDone={() => setEdited(null)} />
    );
  return (
    <Dialog key="list" title={t.templates} onClose={onClose}>
      <p className="sub">{t.templatesText}</p>
      {templates.length ? (
        <ul className="rows">
          {templates.map((template) => (
            <li className="between" key={template.id}>
              <div className="clip">
                <strong>{template.title}</strong>
                <small>
                  {t.templateKinds[template.kind][0]} · {template.body}
                </small>
              </div>
              <span className="template-actions">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t.templateEditLabel(template.title)}
                  onClick={() => setEdited(template)}
                >
                  <Icon name="edit" size={18} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t.templateDelete(template.title)}
                  aria-disabled={pending !== null}
                  onClick={() =>
                    run(template.id, async () => {
                      await api('DELETE', `/inbox/templates/${template.id}`);
                      refresh();
                    })
                  }
                >
                  <Icon name="trash" size={18} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p>{t.templatesNone}</p>
      )}
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          {area.close}
        </button>
        <button type="button" className="btn primary" onClick={() => setEdited('new')}>
          {t.templateAdd}
        </button>
      </div>
    </Dialog>
  );
}

function TemplateForm({ template, onDone }: { template: MessageTemplate | null; onDone: () => void }) {
  const { inbox: t, area } = useMessages();
  const { refresh } = useArea();
  const { run, pending, error } = useAction();
  const [form, setForm] = useState({
    kind: template?.kind ?? ('template' as const),
    title: template?.title ?? '',
    body: template?.body ?? '',
  });
  const [checked, setChecked] = useState(false);
  const missing = { title: checked && !form.title.trim(), body: checked && !form.body.trim() };
  const save = () => {
    setChecked(true);
    const first = !form.title.trim() ? 'title' : !form.body.trim() ? 'body' : null;
    if (first) return document.getElementById(`message-template-${first}`)?.focus();
    void run('save', async () => {
      if (template) {
        await api('PUT', `/inbox/templates/${template.id}`, { ...form, position: template.position });
      } else await api('POST', '/inbox/templates', form);
      refresh();
      onDone();
    });
  };
  return (
    <Dialog title={template ? t.templateEdit : t.templateAdd} onClose={onDone}>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <fieldset>
          <legend>{t.templateKind}</legend>
          <div className="stack">
            {(['template', 'quick_reply'] as const).map((kind) => (
              <label key={kind} className="check boxed">
                <input
                  type="radio"
                  name="kind"
                  checked={form.kind === kind}
                  onChange={() => setForm({ ...form, kind })}
                />
                <span>
                  <strong>{t.templateKinds[kind][0]}</strong>
                  <small>{t.templateKinds[kind][1]}</small>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="field">
          <label htmlFor="message-template-title">{t.templateTitle}</label>
          <input
            id="message-template-title"
            maxLength={MESSAGE_TEMPLATE_TITLE_MAX}
            autoComplete="off"
            value={form.title}
            onChange={({ target }) => setForm({ ...form, title: target.value })}
            aria-invalid={missing.title}
            aria-describedby="message-template-title-error"
          />
          <p className="err" id="message-template-title-error" role="alert">
            {missing.title && t.templateTitleMissing}
          </p>
        </div>
        <div className="field">
          <label htmlFor="message-template-body">{t.templateBody}</label>
          <textarea
            id="message-template-body"
            className="area"
            rows={4}
            maxLength={MESSAGE_MAX}
            value={form.body}
            onChange={({ target }) => setForm({ ...form, body: target.value })}
            aria-invalid={missing.body}
            aria-describedby="message-template-body-error"
          />
          <p className="err" id="message-template-body-error" role="alert">
            {missing.body && t.templateBodyMissing}
          </p>
        </div>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={onDone}>
            {area.cancel}
          </button>
          <button className="btn primary" aria-disabled={pending !== null}>
            {area.save}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** Gespräch aus Sicht des Creators: sperren, Vorlagen und Schnellantworten. */
export function CreatorThread({
  conversation,
  messages,
  templates,
  fan,
  settings,
}: {
  conversation: Conversation;
  messages: Page<Message>;
  templates: MessageTemplate[];
  fan: ConversationFan | null;
  settings: InboxSettings | null;
}) {
  const t = useMessages().inbox;
  const { data, act } = useArea();
  const { name } = useOther('creator')(conversation);
  const { blocked } = conversation;
  const of = (kind: MessageTemplate['kind']) => templates.filter((template) => template.kind === kind);
  const path = `/conversations/${conversation.id}/block`;
  // Die Liste daneben zeigt den neuen Stand gleich mit.
  const change = (method: 'PUT' | 'DELETE') => () => api(method, path).then(() => announce({ type: 'read' }));
  const block = change('PUT');
  const unblock = change('DELETE');
  const standing = useStanding();
  const [info, setInfo] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const thread = (
    <Thread
      side="creator"
      conversation={conversation}
      initial={messages}
      zone={data.user.time_zone}
      note={fan ? standing(fan) : undefined}
      attach={{
        currency: data.creator.default_currency,
        sale: data.guardian !== 'not_required' ? 'none' : data.payout.status === 'active' ? 'open' : 'payout',
      }}
      actions={
        fan && (
          <button
            ref={button}
            type="button"
            className="icon-btn info-open"
            aria-label={t.about(name)}
            aria-expanded={info}
            onClick={() => setInfo(true)}
          >
            <Icon name="info" />
          </button>
        )
      }
      closed={
        blocked && (
          <div className="composer closed">
            <p>{t.blockedText}</p>
            <button
              type="button"
              className="btn small"
              onClick={() => void act(unblock, t.unblockDone(name))}
            >
              {t.unblock}
            </button>
          </div>
        )
      }
      tools={(insert) =>
        templates.length > 0 && (
          <div className="composer-tools">
            {of('template').length > 0 && (
              <Menu
                className="btn small"
                button={
                  <>
                    <Icon name="writing" size={16} />
                    {t.insert}
                  </>
                }
              >
                {of('template').map((template) => (
                  <button key={template.id} type="button" onClick={() => insert(template.body)}>
                    {template.title}
                  </button>
                ))}
              </Menu>
            )}
            {of('quick_reply').length > 0 && (
              <div className="choices" role="group" aria-label={t.quick}>
                {of('quick_reply').map((template) => (
                  <button key={template.id} type="button" onClick={() => insert(template.body)}>
                    {template.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      }
    />
  );
  if (!fan) return thread;
  return (
    <>
      <div className="talk-main">{thread}</div>
      <FanInfo
        fan={fan}
        name={name}
        settings={settings}
        open={info}
        onClose={() => {
          setInfo(false);
          button.current?.focus();
        }}
        block={
          !blocked && (
            <button type="button" className="btn small" onClick={() => void act(block, t.blockDone(name))}>
              {t.block}
            </button>
          )
        }
      />
    </>
  );
}
