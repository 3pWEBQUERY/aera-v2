import Image from 'next/image';
import { getMessages, getLocale } from '@/lib/server';
import { Brand } from './brand';
import { LanguageSwitch } from './i18n';

/** Rahmen der Anmeldeseiten: links das Formular, rechts auf breiten Bildschirmen eine Beispielseite. */
export async function Gate({
  children,
  campaign = false,
}: {
  children: React.ReactNode;
  campaign?: boolean;
}) {
  const de = (await getLocale()) === 'de';
  const t = await getMessages();
  return (
    <div className="gate">
      <div className="gate-in">
        <Brand />
        <main className="gate-box" id="inhalt">
          {children}
        </main>
        <LanguageSwitch />
      </div>
      <figure className="gate-pic">
        <Image
          src={campaign ? '/kooperationen.webp' : '/mira.jpg'}
          alt=""
          fill
          priority
          sizes="(max-width: 860px) 1px, 46vw"
        />
        <figcaption>
          {campaign ? (
            <>
              <small>Ovateo</small>
              <p className="fan-name">{de ? 'Deine Kampagne' : 'Your campaign'}</p>
              <p>
                {de
                  ? 'Prüfe dein Briefing und dein Budget. Du entscheidest, wann du die Kampagne veröffentlichst.'
                  : 'Review your brief and budget. You decide when to publish your campaign.'}
              </p>
            </>
          ) : (
            <>
              <small>{t.signIn.example}</small>
              <p className="fan-name">Mira Vale</p>
              <p>{t.signIn.exampleText}</p>
            </>
          )}
        </figcaption>
      </figure>
    </div>
  );
}
