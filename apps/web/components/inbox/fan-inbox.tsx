'use client';
import { MESSAGE_MAX } from '@aera/core/inbox';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { announce } from '@/lib/realtime';
import { imagePath } from '@/lib/images';
import type { ContactOptions, Conversation, Message, Page, PublicPage } from '@/lib/types';
import { Menu } from '../area/menu';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Face } from './inbox';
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

export function FanThread({
  conversation,
  messages,
  contact,
  home,
  zone,
}: {
  conversation: Conversation;
  messages: Page<Message>;
  contact: ContactOptions;
  home: string;
  zone: string;
}) {
  const t = useMessages().inbox;
  const { name, handle } = conversation.creator;
  return (
    <Thread
      side="fan"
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
      closed={
        !contact.can_write_free && (
          <div className="composer closed">
            <WhyNot contact={contact} name={name} handle={handle} home={home} />
          </div>
        )
      }
    />
  );
}

/** Erste Nachricht an einen Creator. */
export function FirstMessage({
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
  const [checked, setChecked] = useState(false);
  const missing = { name: !named && !name.trim(), text: !text.trim() };
  const send = () => {
    setChecked(true);
    const first = missing.name ? 'first-name' : missing.text ? 'first-text' : null;
    if (first) return document.getElementById(first)?.focus();
    void run('send', async () => {
      if (!named) await api('PATCH', '/me', { display_name: name.trim() });
      const { id } = await api<Conversation>('POST', '/conversations', {
        creator_id: creator.id,
        body: text.trim(),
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
          {contact.can_write_free && <p className="sub">{t.firstText}</p>}
        </div>
        {contact.can_write_free ? (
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
            <p className="err" role="alert">
              {error}
            </p>
            <div className="actions start">
              <button className="btn primary" aria-disabled={pending !== null}>
                {t.send}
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
