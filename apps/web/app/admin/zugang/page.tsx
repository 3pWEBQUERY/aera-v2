import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Brand } from '@/components/brand';
import { getMessages, requireUser } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.title };
}

/** Hinweis für Personen mit Rolle, die noch keinen zweiten Faktor haben. */
export default async function Page() {
  const user = await requireUser('/admin');
  if (!user.roles.length) notFound();
  if (user.mfa_enabled) redirect('/admin');
  const t = (await getMessages()).admin;
  return (
    <>
      <header className="mast">
        <Brand />
      </header>
      <main id="inhalt" className="column">
        <section className="panel">
          <div className="inner">
            <h1>{t.factorTitle}</h1>
            <p>{t.factorText}</p>
            <div className="actions start">
              <Link className="btn primary" href="/konto/sicherheit">
                {t.factorAction}
              </Link>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
