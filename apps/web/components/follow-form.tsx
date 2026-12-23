'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { imagePath } from '@/lib/images';
import type { PublicPage } from '@/lib/types';
import { Brand } from './brand';
import { initials } from './creator-page';
import { useMessages } from './i18n';
import { useAction } from './use-action';

export function FollowForm({ creator, home }: { creator: PublicPage['creator']; home: string }) {
  const messages = useMessages();
  const t = messages.site;
  const router = useRouter();
  const { run, pending, error } = useAction();
  const { name, handle, avatar, following } = creator;
  const [email, setEmail] = useState(creator.email_opt_in);
  const set = (follow: boolean, email_opt_in = email) =>
    run('follow', async () => {
      await (follow
        ? api('POST', `/creators/${handle}/follow`, { email_opt_in })
        : api('DELETE', `/creators/${handle}/follow`));
      setEmail(follow && email_opt_in);
      router.refresh();
    });
  return (
    <>
      <header className="mast">
        <Brand />
      </header>
      <main id="inhalt" className="column">
        <section className="panel">
          <div className="inner follow">
            <span className="face">{avatar ? <img src={imagePath(avatar)} alt="" /> : initials(name)}</span>
            <div aria-live="polite">
              <h1>{following ? t.followed(name) : t.followTitle(name)}</h1>
              <p className="sub">{following ? t.followedText : t.followText}</p>
            </div>
            {/* Wer schon folgt, ändert die Zustimmung direkt. Sonst gilt sie mit dem Folgen. */}
            <label className="check">
              <input
                type="checkbox"
                checked={email}
                aria-disabled={pending !== null}
                onChange={({ target }) => {
                  if (pending) return;
                  if (following) void set(true, target.checked);
                  else setEmail(target.checked);
                }}
              />
              <span>
                <strong>{t.emailOptIn}</strong>
                <small>{t.emailOptInText}</small>
              </span>
            </label>
            <p className="err" role="alert">
              {error}
            </p>
            <div className="actions start">
              {following ? (
                <>
                  <a className="btn primary" href={home}>
                    {t.toPage(name)}
                  </a>
                  <Link className="btn" href="/entdecken">
                    {messages.member.discover}
                  </Link>
                  <button
                    type="button"
                    className="btn"
                    aria-disabled={pending !== null}
                    onClick={() => set(false)}
                  >
                    {t.unfollow}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn primary"
                    aria-disabled={pending !== null}
                    onClick={() => set(true)}
                  >
                    {t.followAction}
                  </button>
                  <a className="btn" href={home}>
                    {t.back}
                  </a>
                </>
              )}
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
