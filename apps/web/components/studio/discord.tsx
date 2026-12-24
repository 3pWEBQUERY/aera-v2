'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { DiscordSettings } from '@/lib/types';
import { useArea } from '../area/area';
import { Menu } from '../area/menu';
import { Confirm } from '../area/sheet';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { SocialIcon } from '../social-icons';
import { useAction } from '../use-action';
import { Shell } from './shell';

/** Führt zu Discord und danach hierher zurück. */
const START = '/v1/discord/start';
type Server = NonNullable<DiscordSettings['server']>;

/** Server bei Discord verbinden und Rollen zuordnen (C-5). */
export function Discord({ settings, result }: { settings: DiscordSettings; result?: string }) {
  const t = useMessages().discord;
  const { available, server } = settings;
  const failed = result && result !== 'verbunden' && (t.failed[result as keyof typeof t.failed] ?? '');
  return (
    <Shell view="discord">
      {failed ? (
        <p className="notice" role="alert">
          {failed}
        </p>
      ) : (
        result === 'verbunden' &&
        server?.status === 'active' && (
          <p className="notice good" role="status">
            {t.connected}
          </p>
        )
      )}
      {server ? (
        <>
          <Connected server={server} available={available} />
          {server.status === 'active' && available && <Roles server={server} />}
        </>
      ) : (
        <section className="panel" aria-labelledby="discord-connect">
          <header>
            <h2 id="discord-connect">{t.connect}</h2>
          </header>
          <div className="nothing">
            <p>{available ? t.intro : t.notReady}</p>
            {available && (
              <>
                <a className="btn primary" href={START}>
                  <SocialIcon network="discord" size={18} />
                  {t.connect}
                </a>
                <p className="sub">{t.permissions}</p>
              </>
            )}
          </div>
        </section>
      )}
    </Shell>
  );
}

function Connected({ server, available }: { server: Server; available: boolean }) {
  const t = useMessages().discord;
  const { say, refresh } = useArea();
  const { run, pending, error } = useAction();
  const [asking, setAsking] = useState(false);
  const active = server.status === 'active';
  return (
    <section className="panel spill" aria-label={server.name}>
      <div className="channel">
        <div className="channel-head">
          <SocialIcon network="discord" />
          <div className="post-info">
            <strong>{server.name}</strong>
            <small>{t.members(server.member_count)}</small>
          </div>
          <span className={active ? 'tag calm' : 'tag warn'}>{active ? t.active : t.disconnected}</span>
          <Menu className="icon-btn" label={t.options(server.name)} button={<Icon name="dots" />}>
            {available && (
              <a href={START}>
                <Icon name="link" />
                {t.reconnect}
              </a>
            )}
            <button type="button" onClick={() => setAsking(true)}>
              <Icon name="trash" />
              {t.remove}
            </button>
          </Menu>
        </div>
        {!active && (
          <div className="notice channel-lost">
            <p>{t.disconnectedText}</p>
            {available && (
              <a className="btn small" href={START}>
                {t.reconnect}
              </a>
            )}
          </div>
        )}
      </div>
      {asking && (
        <Confirm
          title={t.removeTitle(server.name)}
          text={error || t.removeText}
          action={t.remove}
          pending={pending !== null}
          onClose={() => setAsking(false)}
          onConfirm={() =>
            run('remove', async () => {
              await api('DELETE', '/discord');
              setAsking(false);
              refresh();
              say(t.removed);
            })
          }
        />
      )}
    </section>
  );
}

/** Welche Rolle eine Stufe bei Discord bringt. */
function Roles({ server: { roles, mappings } }: { server: Server }) {
  const messages = useMessages();
  const t = messages.discord;
  const { data, say, refresh } = useArea();
  const { run, pending, error } = useAction();
  const mapped = (tier: string) => mappings.find((m) => m.tier_id === tier);
  // Eine archivierte Stufe kann noch Mitglieder haben.
  const tiers = data.tiers.filter((tier) => tier.status !== 'archived' || mapped(tier.id));
  const [chosen, setChosen] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      mappings.map((m) => [m.tier_id, roles?.some((role) => role.id === m.role_id) ? m.role_id : '']),
    ),
  );
  if (tiers.length === 0)
    return (
      <section className="panel nothing">
        <p>{t.noTiers}</p>
        <Link className="btn" href="/studio/angebote">
          {t.toOffers}
        </Link>
      </section>
    );
  /** Was an der gespeicherten Rolle nicht stimmt. */
  const trouble = (tier: string) => {
    const saved = mapped(tier);
    if (!saved || !roles) return '';
    if (!roles.some((role) => role.id === saved.role_id)) return chosen[tier] ? '' : t.gone(saved.role_name);
    return saved.failed && chosen[tier] === saved.role_id ? t.refused(saved.role_name) : '';
  };
  return (
    <section className="panel" aria-labelledby="discord-roles">
      <header>
        <h2 id="discord-roles">{t.roles}</h2>
      </header>
      {!roles ? (
        <p className="nothing">{t.noAnswer}</p>
      ) : (
        <form
          className="stack discord-roles"
          onSubmit={(event) => {
            event.preventDefault();
            // Wer wählt, bevor React gestartet ist, sieht seine Wahl, doch der Zustand kennt sie nicht.
            const fields = event.currentTarget.elements;
            const picked = Object.fromEntries(
              tiers.map(({ id }) => [id, (fields.namedItem(`role-${id}`) as HTMLSelectElement).value]),
            );
            setChosen(picked);
            void run('save', async () => {
              await api('PUT', '/discord/roles', {
                items: tiers.flatMap(({ id }) => (picked[id] ? [{ tier_id: id, role_id: picked[id] }] : [])),
              });
              refresh();
              say(messages.area.saved);
            });
          }}
        >
          <p className="sub">{t.rolesText}</p>
          {tiers.map((tier) => (
            <div className="field" key={tier.id}>
              <label htmlFor={`role-${tier.id}`}>{tier.name}</label>
              <select
                id={`role-${tier.id}`}
                value={chosen[tier.id] ?? ''}
                aria-invalid={Boolean(trouble(tier.id))}
                aria-describedby={`role-${tier.id}-error`}
                onChange={({ target }) => setChosen({ ...chosen, [tier.id]: target.value })}
              >
                <option value="">{t.noRole}</option>
                {roles.map((role) => (
                  <option
                    key={role.id}
                    value={role.id}
                    disabled={!role.assignable && role.id !== mapped(tier.id)?.role_id}
                  >
                    {role.assignable ? role.name : t.tooHigh(role.name)}
                  </option>
                ))}
              </select>
              <p className="err" id={`role-${tier.id}-error`}>
                {trouble(tier.id)}
              </p>
            </div>
          ))}
          <p className="sub">{t.order}</p>
          <p className="err" role="alert">
            {error}
          </p>
          <div className="actions">
            <button className="btn primary" aria-disabled={pending !== null}>
              {messages.area.save}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
