'use client';
import { MESSAGE_MAX } from '@aera/core/inbox';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { drafts } from '@/lib/drafts';
import { imagePath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import { announce } from '@/lib/realtime';
import type { ContactOptions, Conversation, Message, Page, PublicPage } from '@/lib/types';
import { Menu } from '../area/menu';
import { CheckoutProvider, useCheckout } from '../checkout/context';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Face } from './inbox';
import { useDirectSecurity } from './direct-security';
import { Thread } from './thread';

/** Warum hier niemand schreiben kann, und was dagegen hilft. */
function WhyNot({
  contact,
  name,
  handle,
  home,
}: {
  contact: ContactOptions;
  name: string;
  handle: string;
  home: string;
}) {
  const t = useMessages().inbox;
  return (
    <>
      <p>
        {contact.needs === 'follow'
          ? t.needsFollow(name)
          : contact.needs === 'membership'
            ? t.needsMembership(name)
            : t.cannot(name)}
      </p>
      {contact.needs === 'follow' ? (
        <a className="btn small" href={`/folgen/${handle}`}>
          {t.follow(name)}
        </a>
      ) : (
        <a className="btn small" href={home}>
          {t.toPage(name)}
        </a>
      )}
    </>
  );
}

/** Kasse für eine bezahlte Nachricht (D-2). */
function usePaid(creator: PublicPage['creator'], contact: ContactOptions) {
  const checkout = useCheckout();
  const [chosen, setChosen] = useState(false);
  const { prices, reply_deadline_days: days } = contact;
  const price = prices.find((p) => p.currency === creator.default_currency) ?? prices[0];
  if (!checkout || !contact.paid_messages_enabled || !price) return null;
  return {
    days,
    total: formatPrice(price.amount_minor, price.currency),
    /** Diese Nachricht wird bezahlt: gewählt oder weil es anders nicht geht. */
    active: chosen || !contact.can_write_free,
    chosen,
    setChosen,
    start: (seal: string) =>
      checkout({
        kind: 'paid_message',
        seal,
        days,
        currency: price.currency,
        currencies: prices.map((p) => p.currency),
      }),
  };
}

/** Preis und Frist. Wer auch kostenlos schreiben darf, wählt sie dazu. */
function PaidNote({
  paid,
  contact,
  name,
  home,
  handle,
}: {
  paid: NonNullable<ReturnType<typeof usePaid>>;
  contact: ContactOptions;
  name: string;
  home: string;
  handle: string;
}) {
  const t = useMessages().inbox;
  const back = t.payBack(name, paid.days);
  if (contact.can_write_free) {
    return (
      <label className="check">
        <input
          type="checkbox"
          checked={paid.chosen}
          onChange={({ target }) => paid.setChosen(target.checked)}
        />
        <span>
          <strong>{t.payOption(paid.days, paid.total)}</strong>
          {paid.chosen && <small>{back}</small>}
        </span>
      </label>
    );
  }
  return (
    <p className="sub">
      {t.payOnly(paid.total)} {back}{' '}
      {contact.needs && (
        <a href={contact.needs === 'follow' ? `/folgen/${handle}` : home}>{t.freeFor[contact.needs]}</a>
      )}
    </p>
  );
}

interface Shop {
  /** Fehlt, solange Zahlungen nicht eingerichtet sind. */
  stripeKey: string | null;
  origin: string;
}

export function FanThread({
  stripeKey,
  origin,
  ...props
}: Shop & Omit<Parameters<typeof FanTalk>[0], 'round'>) {
  const { id, creator } = props.conversation;
  /** Nach dem Kauf beginnt das Textfeld leer. */
  const [round, setRound] = useState(0);
  return (
    <CheckoutProvider
      creator={creator}
      stripeKey={stripeKey}
      origin={origin}
      onBought={(kind) => {
        // Ein freigeschalteter Anhang lässt den angefangenen Text stehen.
        if (kind === 'paid_message') {
          drafts.forget(id);
          setRound(round + 1);
        }
        announce({ type: 'message', conversation_id: id });
      }}
    >
      <FanTalk round={round} {...props} />
    </CheckoutProvider>
  );
}

function FanTalk({
  round,
  conversation,
  messages,
  contact,
  home,
  zone,
}: {
  round: number;
  conversation: Conversation;
  messages: Page<Message>;
  contact: ContactOptions;
  home: string;
  zone: string;
}) {
  const t = useMessages().inbox;
  const { name, handle } = conversation.creator;
  const paid = usePaid(conversation.creator, contact);
  return (
    <Thread
      side="fan"
      round={round}
      conversation={conversation}
      initial={messages}
      zone={zone}
      actions={
        <Menu className="icon-btn" label={t.options(name)} button={<Icon name="dots" />}>
          <a href={home}>
            <Icon name="page" />
            {t.openPage}
          </a>
        </Menu>
      }
      attach={{
        currency: conversation.creator.default_currency,
        sale: 'none',
        conversationId: conversation.id,
        wait: contact.can_attach ? undefined : t.attachLater(name),
      }}
      closed={
        !contact.can_write_free &&
        !paid && (
          <div className="composer closed">
            <WhyNot contact={contact} name={name} handle={handle} home={home} />
          </div>
        )
      }
      pay={
        paid?.active
          ? (seal, body) => {
              drafts.keep(conversation.id, body);
              paid.start(seal);
            }
          : undefined
      }
      tools={() => paid && <PaidNote paid={paid} contact={contact} name={name} home={home} handle={handle} />}
    />
  );
}

/** Erste Nachricht an einen Creator. */
export function FirstMessage({ stripeKey, origin, ...props }: Shop & Parameters<typeof FirstForm>[0]) {
  return (
    <CheckoutProvider
      creator={props.creator}
      stripeKey={stripeKey}
      origin={origin}
      // Die Seite führt danach selbst ins Gespräch.
      onBought={() => drafts.forget(props.creator.id)}
    >
      <FirstForm {...props} />
    </CheckoutProvider>
  );
}

function FirstForm({
  creator,
  contact,
  home,
  named,
}: {
  creator: PublicPage['creator'];
  contact: ContactOptions;
  home: string;
  /** Das Konto hat schon einen Namen. */
  named: boolean;
}) {
  const t = useMessages().inbox;
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  // Nach einer Zahlung, die ausserhalb der Seite scheiterte, steht der Text wieder da.
  useEffect(() => setText((now) => now || drafts.restore(creator.id)), [creator.id]);
  const paid = usePaid(creator, contact);
  /** Folgen ist kostenlos und geschieht mit dem Senden. */
  const joins = contact.needs === 'follow' && !paid;
  const open = contact.can_write_free || paid || joins;
  const security = useDirectSecurity('creator_id=' + creator.id);
  const [checked, setChecked] = useState(false);
  const missing = { name: !named && !name.trim(), text: !text.trim() };
  const send = () => {
    if (!security.ready) return;
    setChecked(true);
    const first = missing.name ? 'first-name' : missing.text ? 'first-text' : null;
    if (first) return document.getElementById(first)?.focus();
    void run('send', async () => {
      if (!named) await api('PATCH', '/me', { display_name: name.trim() });
      if (paid?.active) {
        drafts.keep(creator.id, text.trim());
        return paid.start((await security.protect(text.trim(), [], undefined, true)).seal);
      }
      if (joins) await api('POST', `/creators/${creator.handle}/follow`, { email_opt_in: false });
      const { id } = await api<Conversation>('POST', '/conversations', {
        creator_id: creator.id,
        ...(await security.protect(text.trim())),
      }).catch(async (err) => {
        await security.refresh();
        throw err;
      });
      announce({ type: 'message', conversation_id: id });
      router.replace(`/postfach/${id}`);
      router.refresh();
    });
  };
  return (
    <section className="panel">
      <div className="inner follow first">
        <Face name={creator.name} image={creator.avatar && imagePath(creator.avatar)} />
        <div>
          <h1>{t.firstTitle(creator.name)}</h1>
          {open && (
            <p className="sub">
              {t.firstText} {security.button}
            </p>
          )}
          {open && security.notice}
          {open && security.modal}
        </div>
        {open ? (
          <form
            className="stack"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            {!named && (
              <div className="field">
                <label htmlFor="first-name">{t.yourName}</label>
                <input
                  id="first-name"
                  autoComplete="name"
                  maxLength={80}
                  value={name}
                  onChange={({ target }) => setName(target.value)}
                  aria-invalid={checked && missing.name}
                  aria-describedby="first-name-hint first-name-error"
                />
                <small id="first-name-hint">{t.yourNameHint(creator.name)}</small>
                <p className="err" id="first-name-error" role="alert">
                  {checked && missing.name && t.nameMissing}
                </p>
              </div>
            )}
            <div className="field">
              <label htmlFor="first-text">{t.write}</label>
              <textarea
                id="first-text"
                className="area"
                rows={5}
                maxLength={MESSAGE_MAX}
                value={text}
                onChange={({ target }) => setText(target.value)}
                aria-invalid={checked && missing.text}
                aria-describedby="first-text-error"
              />
              <p className="err" id="first-text-error" role="alert">
                {checked && missing.text && t.textMissing}
              </p>
            </div>
            {paid && (
              <PaidNote
                paid={paid}
                contact={contact}
                name={creator.name}
                home={home}
                handle={creator.handle}
              />
            )}
            {joins && <p className="sub">{t.joins(creator.name)}</p>}
            <p className="err" role="alert">
              {error}
            </p>
            <div className="actions start">
              <button
                className="btn primary"
                disabled={!security.ready}
                aria-disabled={pending !== null || !security.ready}
              >
                {paid?.active ? t.toPayment : joins ? t.joinSend : t.send}
              </button>
              <a className="btn" href={home}>
                {t.toPage(creator.name)}
              </a>
            </div>
          </form>
        ) : (
          <WhyNot contact={contact} name={creator.name} handle={creator.handle} home={home} />
        )}
      </div>
    </section>
  );
}
