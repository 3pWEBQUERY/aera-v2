import type { Metadata } from 'next';
import Link from 'next/link';
import { Brand } from '@/components/brand';
import { ReportForm } from '@/components/report-form';
import type { SearchParams } from '@/lib/paths';
import { findMessage, findReported } from '@/lib/report';
import { getMessages, getUser } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).report.title, robots: { index: false } };
}

/** Meldeweg für alle, auch ohne Konto (A-3) und für Urheberrecht (A-5). */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { adresse, kommentar, gespraech, nachricht } = await searchParams;
  const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined);
  const address = text(adresse);
  const [talk, message] = [text(gespraech), text(nachricht)];
  const [t, user, reported] = await Promise.all([
    getMessages(),
    getUser(),
    talk && message ? findMessage(talk, message) : address ? findReported(address, text(kommentar)) : null,
  ]);
  const r = t.report;
  return (
    <>
      <header className="mast">
        <Brand />
      </header>
      <main id="inhalt" className="column">
        {reported ? (
          <ReportForm reported={reported} signedIn={user !== null} />
        ) : (
          <section className="panel">
            <form className="inner" action="/melden">
              <h1>{r.addressTitle}</h1>
              <div className="field">
                <label htmlFor="adresse">{r.address}</label>
                <input
                  id="adresse"
                  name="adresse"
                  required
                  maxLength={500}
                  inputMode="url"
                  autoCapitalize="none"
                  spellCheck={false}
                  defaultValue={address}
                  aria-invalid={address !== undefined}
                  aria-describedby="adresse-hinweis"
                />
                <p id="adresse-hinweis" className={address ? 'err' : 'sub'} role={address && 'alert'}>
                  {address ? r.addressWrong : r.addressHint}
                </p>
              </div>
              <div className="actions start">
                <button className="btn primary">{r.next}</button>
              </div>
            </form>
          </section>
        )}
        {reported && (
          <Link className="btn quiet back" href="/melden">
            {r.other}
          </Link>
        )}
      </main>
    </>
  );
}
