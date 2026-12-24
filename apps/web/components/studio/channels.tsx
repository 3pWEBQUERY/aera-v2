'use client';
import {
  CHANNELS_MAX,
  CHAT_COMMAND,
  CHAT_TEXT_MAX,
  hasLink,
  PLATFORM_NAMES,
  type Platform,
} from '@aera/core/channels';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { postTime } from '@/lib/post-time';
import type { Integration, Integrations } from '@/lib/types';
import { useArea } from '../area/area';
import { Menu } from '../area/menu';
import { Confirm } from '../area/sheet';
import { Dialog } from '../dialog';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { SocialIcon } from '../social-icons';
import { useAction } from '../use-action';
import { FeatureOff } from './feature-off';
import { Shell } from './shell';

type Chat = NonNullable<Integration['chat']>;

/** Führt zur Plattform und danach hierher zurück. */
const startUrl = (platform: Platform, chat = false) =>
  `/v1/integrations/${platform}/start${chat ? '?chat=1' : ''}`;

/** Verknüpfte Kanäle im Studio (SA-1, SA-2, SA-4, SA-5). */
export function Channels({
  platforms,
  items,
  linked,
  failure,
}: Integrations & {
  /** Eben verknüpft, oder woran es gescheitert ist. */
  linked?: string;
  failure?: string;
}) {
  const t = useMessages().channels;
  const fresh = items.find((item) => item.id === linked);
  const failed = failure && (t.failed[failure as keyof typeof t.failed] ?? t.failed.anbieter);
  return (
    <Shell view="channels">
      <FeatureOff feature="stream_tools" />
      {failed ? (
        <p className="notice" role="alert">
          {failed}
        </p>
      ) : (
        fresh && (
          <p className="notice good" role="status">
            {t.linked(fresh.title)}
          </p>
        )
      )}
      {items.length > 0 && (
        <section className="panel spill" aria-label={t.title}>
          <ul>
            {items.map((item) => (
              <Channel key={item.id} item={item} available={platforms.includes(item.platform)} />
            ))}
          </ul>
        </section>
      )}
      {items.length < CHANNELS_MAX && (
        <section className="panel" aria-labelledby="channel-add">
          <header>
            <h2 id="channel-add">{t.add}</h2>
          </header>
          <div className="nothing">
            <p>{platforms.length ? t.intro : t.notReady}</p>
            <div className="channel-links">
              {platforms.map((platform) => (
                <a key={platform} className="btn" href={startUrl(platform)}>
                  <SocialIcon network={platform} size={18} />
                  {t.link(PLATFORM_NAMES[platform])}
                </a>
              ))}
            </div>
            {platforms.includes('youtube') && <p className="sub">{t.youtube}</p>}
          </div>
        </section>
      )}
    </Shell>
  );
}

function Channel({ item, available }: { item: Integration; available: boolean }) {
  const t = useMessages().channels;
  const area = useMessages().area;
  const locale = useLocale();
  const { data, act, say, refresh } = useArea();
  const { run, pending, error } = useAction();
  const [asking, setAsking] = useState<'remove' | 'chat' | 'allow' | null>(null);
  const { platform, title, chat } = item;
  const name = PLATFORM_NAMES[platform];
  const path = `/integrations/${item.id}`;
  const active = item.status === 'active';
  const save = (change: object) => act(() => api('PATCH', path, change), area.saved);
  const toggle = (
    label: string,
    hint: string,
    checked: boolean,
    onChange: (checked: boolean) => void,
    extra?: React.ReactNode,
  ) => (
    <div className="channel-switch">
      <label className="switch-row">
        <span>
          <strong>{label}</strong>
          {hint && <small>{hint}</small>}
        </span>
        <input
          className="switch"
          type="checkbox"
          role="switch"
          aria-label={`${label}: ${title}`}
          checked={checked}
          onChange={({ target }) => onChange(target.checked)}
        />
      </label>
      {extra}
    </div>
  );
  return (
    <li className="channel">
      <div className="channel-head">
        <SocialIcon network={platform} />
        <div className="post-info">
          <strong>
            <a href={item.url} target="_blank" rel="noopener noreferrer">
              {title}
            </a>
          </strong>
          <small>
            {name} ·{' '}
            {item.checked_at
              ? t.checkedAt(postTime(item.checked_at, data.user.time_zone, locale))
              : t.notChecked}
          </small>
        </div>
        <span className={!active ? 'tag warn' : item.live ? 'tag' : 'tag calm'}>
          {!active ? t.disconnected : item.live ? t.live : t.active}
        </span>
        <Menu className="icon-btn" label={t.options(title)} button={<Icon name="dots" />}>
          {active && available && (
            <button
              type="button"
              onClick={() =>
                run('check', async () => {
                  const now = await api<Integration>('POST', `${path}/check`);
                  say(now.status !== 'active' ? t.disconnected : now.live ? t.isLive : t.notLive);
                  refresh();
                })
              }
            >
              <Icon name="search" />
              {t.check}
            </button>
          )}
          {available && (
            <a href={startUrl(platform, chat?.enabled)}>
              <Icon name="link" />
              {t.relink}
            </a>
          )}
          <button type="button" onClick={() => setAsking('remove')}>
            <Icon name="trash" />
            {t.remove}
          </button>
        </Menu>
      </div>
      {!active && (
        <div className="notice channel-lost">
          <p>{t.disconnectedText(name)}</p>
          {available && (
            <a className="btn small" href={startUrl(platform, chat?.enabled)}>
              {t.relink}
            </a>
          )}
        </div>
      )}
      {error && asking === null && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      {toggle(t.showLive, t.showLiveHint, item.show_live, (show_live) => void save({ show_live }))}
      {toggle(t.notify, t.notifyHint, item.notify_fans, (notify_fans) => void save({ notify_fans }))}
      {chat &&
        toggle(
          t.chat,
          chat.enabled ? t.chatOn(chat.command) : t.chatOff,
          chat.enabled,
          (enabled) => {
            if (enabled && !chat.allowed) return setAsking('allow');
            void save({ chat: { enabled, command: chat.command, text: chat.text } });
          },
          <button type="button" className="btn small" onClick={() => setAsking('chat')}>
            {t.chatEdit}
          </button>,
        )}
      {asking === 'chat' && chat && <ChatForm path={path} chat={chat} onClose={() => setAsking(null)} />}
      {asking === 'allow' && (
        <Dialog title={t.chatAllowTitle(name)} onClose={() => setAsking(null)}>
          <p>{t.chatAllowText(name)}</p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => setAsking(null)}>
              {area.cancel}
            </button>
            <a className="btn primary" href={startUrl(platform, true)}>
              {t.chatAllow(name)}
            </a>
          </div>
        </Dialog>
      )}
      {asking === 'remove' && (
        <Confirm
          title={t.removeTitle(title)}
          text={error || t.removeText}
          action={t.remove}
          pending={pending !== null}
          onClose={() => setAsking(null)}
          onConfirm={() =>
            run('remove', async () => {
              await api('DELETE', path);
              setAsking(null);
              refresh();
              say(t.removed);
            })
          }
        />
      )}
    </li>
  );
}

/** Befehl und Antwort im Chat (SA-5). */
function ChatForm({ path, chat, onClose }: { path: string; chat: Chat; onClose: () => void }) {
  const messages = useMessages();
  const t = messages.channels;
  const { refresh, say } = useArea();
  const { run, pending, error } = useAction();
  const [command, setCommand] = useState(chat.command);
  const [text, setText] = useState(chat.text);
  const [errors, setErrors] = useState<{ command?: string; text?: string }>({});
  const commandInput = useRef<HTMLInputElement>(null);
  const textInput = useRef<HTMLInputElement>(null);
  return (
    <Dialog title={t.chatTitle} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const found = {
            ...(!CHAT_COMMAND.test(command.trim()) && { command: t.commandInvalid }),
            ...(!text.trim() ? { text: t.textMissing } : hasLink(text) && { text: t.textLink }),
          };
          setErrors(found);
          if (found.command) return commandInput.current?.focus();
          if (found.text) return textInput.current?.focus();
          void run('save', async () => {
            await api('PATCH', path, {
              chat: { enabled: chat.enabled, command: command.trim(), text: text.trim() },
            });
            onClose();
            refresh();
            say(messages.area.saved);
          });
        }}
      >
        <div className="field">
          <label htmlFor="chat-command">{t.command}</label>
          <input
            ref={commandInput}
            id="chat-command"
            autoComplete="off"
            autoCapitalize="none"
            maxLength={25}
            value={command}
            onChange={({ target }) => {
              setCommand(target.value);
              setErrors({});
            }}
            aria-invalid={Boolean(errors.command)}
            aria-describedby="chat-command-hint chat-command-error"
          />
          <small id="chat-command-hint">{t.commandHint}</small>
          <p className="err" id="chat-command-error">
            {errors.command}
          </p>
        </div>
        <div className="field">
          <label htmlFor="chat-text">{t.text}</label>
          <input
            ref={textInput}
            id="chat-text"
            autoComplete="off"
            maxLength={CHAT_TEXT_MAX}
            value={text}
            onChange={({ target }) => {
              setText(target.value);
              setErrors({});
            }}
            aria-invalid={Boolean(errors.text)}
            aria-describedby="chat-text-hint chat-text-error"
          />
          <small id="chat-text-hint">{t.textHint}</small>
          <p className="err" id="chat-text-error">
            {errors.text}
          </p>
        </div>
        <div>
          <strong>{t.preview}</strong>
          <p className="sub chat-answer">
            {text.trim()} {chat.url}
          </p>
        </div>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {messages.area.cancel}
          </button>
          <button className="btn primary" aria-disabled={pending !== null}>
            {messages.area.save}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
