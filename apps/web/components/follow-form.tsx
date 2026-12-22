'use client';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { imagePath } from '@/lib/images';
import type { PublicPage } from '@/lib/types';
import { Brand } from './brand';
import { initials } from './creator-page';
import { useMessages } from './i18n';
import { useAction } from './use-action';

export function FollowForm({ creator, home }: { creator: PublicPage['creator']; home: string }) {
  const t = useMessages().site;
  const router = useRouter();
  const { run, pending, error } = useAction();
  const { name, handle, avatar, following } = creator;
  const set = (follow: boolean) =>
    run('follow', async () => {
      await (follow
        ? api('POST', `/creators/${handle}/follow`, { email_opt_in: false })
        : api('DELETE', `/creators/${handle}/follow`));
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
            <p className="err" role="alert">
              {error}
            </p>
            <div className="actions start">
              {following ? (
                <>
                  <a className="btn primary" href={home}>
                    {t.toPage(name)}
                  </a>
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
