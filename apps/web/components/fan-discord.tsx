'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { MyDiscord } from '@/lib/types';
import { Confirm } from './area/sheet';
import { useMessages } from './i18n';
import { SocialIcon } from './social-icons';
import { useAction } from './use-action';

/** Server bei Discord, die zu den laufenden Mitgliedschaften gehören (C-5). */
export function FanDiscord({ account, items, result }: MyDiscord & { result?: string }) {
  const t = useMessages().myDiscord;
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState(false);
  const failed = result && result !== 'beigetreten' && (t.failed[result as keyof typeof t.failed] ?? '');
  const good = done ? t.unlinked : result === 'beigetreten' ? t.welcome : '';
  if (!items.length && !account && !failed && !good) return null;
  return (
    <section className="group" id="discord" aria-labelledby="discord-title">
      <h2 id="discord-title">{t.title}</h2>
      {failed && !done ? (
        <p className="notice" role="alert">
          {failed}
        </p>
      ) : (
        good && (
          <p className="notice good" role="status">
            {good}
          </p>
        )
      )}
      {items.length > 0 && <p className="sub">{t.text}</p>}
      {(items.length > 0 || account) && (
        <ul className="panel payments">
          {items.map(({ creator, server, joined }) => (
            <li key={creator.handle}>
              <span>
                <strong>{server}</strong>
                <small>{creator.name}</small>
              </span>
              {joined ? (
                <span className="tag calm">{t.joined}</span>
              ) : (
                <a
                  className="btn small"
                  href={`/v1/discord/join/${creator.handle}`}
                  aria-label={t.joinOf(server)}
                >
                  <SocialIcon network="discord" size={16} />
                  {t.join}
                </a>
              )}
            </li>
          ))}
          {account && (
            <li>
              <span>
                <small>{t.account(account.name)}</small>
              </span>
              <button
                type="button"
                className="btn small"
                aria-label={t.unlinkOf}
                onClick={() => setAsking(true)}
              >
                {t.unlink}
              </button>
            </li>
          )}
        </ul>
      )}
      {asking && (
        <Confirm
          title={t.unlinkTitle}
          text={error || t.unlinkText}
          action={t.unlink}
          pending={pending !== null}
          onClose={() => setAsking(false)}
          onConfirm={() =>
            run('unlink', async () => {
              await api('DELETE', '/me/discord');
              setAsking(false);
              setDone(true);
              router.refresh();
            })
          }
        />
      )}
    </section>
  );
}
