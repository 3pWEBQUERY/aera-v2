'use client';
import Image from 'next/image';
import Link from 'next/link';
import { LanguageSwitch, useLocale, useMessages } from '../i18n';
import { examples, type ExampleId } from './examples';
import styles from './Home.module.css';
import { AccountLink, Bars, SectionLinks, START_PATH, useShell } from './shell';

export const ExampleMark = () => <span className={styles.example}>{useMessages().home.example}</span>;

export function ExampleView({ id }: { id: ExampleId }) {
  const t = useMessages().home.profile;
  const profile = examples[useLocale()].profiles[id];
  return (
    <>
      <Image
        className={styles.modalCover}
        src={profile.photo}
        alt={profile.alt}
        width={1200}
        height={900}
        sizes="(max-width: 560px) 100vw, 520px"
      />
      <div className={styles.modalBody}>
        <div className={styles.kicker}>
          <Bars />
          {profile.category}, {profile.city}
          <ExampleMark />
        </div>
        <h2 id={useShell().titleId}>{profile.name}</h2>
        <p>{profile.intro}</p>
        <details open>
          <summary>{t.publicPost(profile.post)}</summary>
          <p>{profile.excerpt}</p>
        </details>
        <details>
          <summary>{t.members}</summary>
          <p>{profile.member}</p>
        </details>
      </div>
    </>
  );
}

/** Menü auf schmalen Bildschirmen. */
export function MenuView() {
  const t = useMessages().home;
  const { titleId, close } = useShell();
  return (
    <div className={styles.modalBody}>
      <h2 id={titleId}>{t.menuTitle}</h2>
      <nav className={styles.menuBox} aria-label={t.nav.label}>
        <SectionLinks onClick={close} />
        <AccountLink />
        <Link href={START_PATH}>{t.nav.create}</Link>
      </nav>
      <LanguageSwitch className="btn quiet" />
    </div>
  );
}
