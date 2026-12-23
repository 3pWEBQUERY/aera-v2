import Link from 'next/link';
import { Brand } from '@/components/brand';
import { getMessages } from '@/lib/server';

/** Abgelaufen, geschlossen oder von jemand anderem geöffnet. */
export default async function NotFound() {
  const t = (await getMessages()).admin;
  return (
    <>
      <header className="mast">
        <Brand />
      </header>
      <main id="inhalt" className="column">
        <section className="panel">
          <div className="inner">
            <h1>{t.ended}</h1>
            <p>{t.endedText}</p>
            <div className="actions start">
              <Link className="btn primary" href="/admin/support">
                {t.reopen}
              </Link>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
