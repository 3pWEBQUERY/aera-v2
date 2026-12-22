import Image from 'next/image';
import { getMessages } from '@/lib/server';
import { Brand } from './brand';
import { LanguageSwitch } from './i18n';

/** Rahmen der Anmeldeseiten: links das Formular, rechts auf breiten Bildschirmen eine Beispielseite. */
export async function Gate({ children }: { children: React.ReactNode }) {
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
        <Image src="/mira.jpg" alt="" fill priority sizes="(max-width: 860px) 1px, 46vw" />
        <figcaption>
          <small>{t.signIn.example}</small>
          <p className="fan-name">Mira Vale</p>
          <p>{t.signIn.exampleText}</p>
        </figcaption>
      </figure>
    </div>
  );
}
