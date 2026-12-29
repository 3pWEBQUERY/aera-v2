'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { MEMBER_HOME } from '@/lib/paths';
import { LanguageSwitch, useMessages } from '../i18n';
import { ExampleView, MenuView } from './dialogs';
import type { ExampleId } from './examples';
import styles from './Home.module.css';
import { useHydrated } from '../use-hydrated';
import { useReducedMotion, useScrollFrame } from './motion';

export const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

/** Wer die Startseite ansieht: ohne Konto, mit Konto oder mit eigener Seite. */
export type Visitor = 'guest' | 'fan' | 'creator';
type View = ExampleId | 'menu';

const ShellContext = createContext<{
  visitor: Visitor;
  onRoadmap: boolean;
  dialogOpen: boolean;
  titleId: string;
  open: (view: View) => void;
  close: () => void;
} | null>(null);

export function useShell() {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error('useShell braucht <Shell>');
  return shell;
}

/** Angemeldete kommen von der Registrierung direkt weiter: zum Einrichten oder zur fertigen Seite. */
export const START_PATH = '/registrieren';

/**
 * Legt die Szenen vor dem ersten Zeichnen aus, wenn Bewegung erwünscht ist. Käme das erst mit React, würde die
 * Seite nachträglich um mehrere Fenster wachsen, und ein Link auf einen Abschnitt landete am falschen Ort.
 */
const SCENES_BEFORE_PAINT =
  "if(!matchMedia('(prefers-reduced-motion: reduce)').matches)" +
  "document.currentScript.parentElement.setAttribute('data-motion','on')";

export function Shell({
  visitor,
  nonce,
  children,
}: {
  visitor: Visitor;
  nonce?: string;
  children: React.ReactNode;
}) {
  const t = useMessages().home;
  const onRoadmap = usePathname() === '/roadmap';
  const reduced = useReducedMotion();
  const hydrated = useHydrated();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [view, setView] = useState<View>();

  useEffect(() => {
    if (view && !dialog.current?.open) dialog.current?.showModal();
  }, [view]);
  const close = () => dialog.current?.close();

  return (
    <ShellContext
      value={{ visitor, onRoadmap, dialogOpen: view !== undefined, titleId, open: setView, close }}
    >
      <div className={styles.root} data-motion={reduced ? undefined : 'on'} suppressHydrationWarning>
        {/* Nur im HTML vom Server: Skripte, die React selbst zeichnet, laufen nicht. */}
        {!onRoadmap && !hydrated && (
          <script
            nonce={nonce}
            suppressHydrationWarning
            dangerouslySetInnerHTML={{ __html: SCENES_BEFORE_PAINT }}
          />
        )}
        <Masthead />
        <main id="inhalt">{children}</main>
        <Footer />
        <dialog
          ref={dialog}
          className={styles.dialog}
          aria-labelledby={titleId}
          onClose={() => setView(undefined)}
          onClick={(event) => {
            // Der Inhalt füllt den Dialog aus, ein Klick auf ihn selbst trifft also den Hintergrund.
            if (event.target === event.currentTarget) close();
          }}
        >
          <button type="button" className={styles.close} aria-label={t.close} onClick={close}>
            <LineIcon path="m6 6 12 12M18 6 6 18" />
          </button>
          {view === 'menu' ? <MenuView /> : view && <ExampleView id={view} />}
        </dialog>
      </div>
    </ShellContext>
  );
}

export const LineIcon = ({ path }: { path: string }) => (
  <svg
    className={styles.icon}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={path} />
  </svg>
);

export const Bars = () => (
  <span className={styles.bars} aria-hidden="true">
    <i />
    <i />
    <i />
    <i />
  </span>
);

const Wordmark = ({ className }: { className?: string }) => (
  <Link
    className={cx(styles.word, 'ovateo-word', className)}
    href="/"
    aria-label={useMessages().home.nav.home}
  >
    <Bars />
    Ovateo
  </Link>
);

function RoadmapLink({ onClick }: { onClick?: () => void }) {
  const { onRoadmap } = useShell();
  const { label } = useMessages().home.roadmap;
  return (
    <Link href="/roadmap" aria-current={onRoadmap ? 'page' : undefined} onClick={onClick}>
      {label}
    </Link>
  );
}

/** Auf der Startseite bleiben Sprungmarken lokal, damit die Sprachwahl in der URL erhalten bleibt. */
export function SectionLinks({ onClick }: { onClick?: () => void }) {
  const t = useMessages().home.nav;
  const home = useShell().onRoadmap ? '/' : '';
  return (
    <>
      <a href={home + '#fuer-creator'} onClick={onClick}>
        {t.forCreators}
      </a>
      <a href={home + '#mitgliedschaft'} onClick={onClick}>
        {t.membership}
      </a>
      <a href={home + '#fuer-fans'} onClick={onClick}>
        {t.forFans}
      </a>
      <a href={home + '#preise'} onClick={onClick}>
        {t.prices}
      </a>
      <a href={home + '#studio'} onClick={onClick}>
        {t.studio}
      </a>
      <Link href="/entdecken" onClick={onClick}>
        {t.discover}
      </Link>
      <RoadmapLink onClick={onClick} />
    </>
  );
}

export function AccountLink({ className }: { className?: string }) {
  const t = useMessages().home.nav;
  const { visitor } = useShell();
  return (
    <Link className={className} href={visitor === 'guest' ? '/anmelden' : MEMBER_HOME}>
      {visitor === 'guest' ? t.signIn : t.account}
    </Link>
  );
}

function Masthead() {
  const t = useMessages().home.nav;
  const { visitor, open } = useShell();
  const ref = useRef<HTMLElement>(null);
  const [solid, setSolid] = useState(false);
  const [away, setAway] = useState(false);
  const lastY = useRef(0);

  useScrollFrame(() => {
    const y = window.scrollY;
    const mast = ref.current;
    const hero = document.querySelector('[data-mast="over"]');
    // Über dem Kopf der Seite bleibt die Leiste durchsichtig.
    setSolid(!!mast && !!hero && hero.getBoundingClientRect().bottom <= mast.offsetHeight);
    setAway(y > window.innerHeight * 0.8 && y > lastY.current && !mast?.matches(':focus-within'));
    lastY.current = y;
  });

  return (
    <header ref={ref} className={cx(styles.mast, solid && styles.scrolled, away && styles.away)}>
      <div className={styles.mastInner}>
        <button type="button" className={styles.mastMenu} aria-label={t.menu} onClick={() => open('menu')}>
          <LineIcon path="M3 7h18M3 12h18M3 17h18" />
        </button>
        <Wordmark className={styles.wordmark} />
        <nav className={styles.mastLinks} aria-label={t.label}>
          <SectionLinks />
        </nav>
        <div className={styles.headTools}>
          <LanguageSwitch compact className={cx(styles.headPill, styles.glass, styles.languageIcon)} />
          <AccountLink className={cx(styles.headPill, styles.glass, styles.account)} />
          <Link
            className={cx(styles.headPill, styles.solid)}
            href={visitor === 'creator' ? '/seite' : START_PATH}
          >
            {visitor === 'creator' ? t.page : t.create}
          </Link>
        </div>
      </div>
    </header>
  );
}

function Footer() {
  const { home: t, help } = useMessages();
  const { onRoadmap } = useShell();
  const home = onRoadmap ? '/' : '';
  return (
    <footer className={styles.footer}>
      <div className={styles.footerNav}>
        <Wordmark className={styles.footWord} />
        <div>
          <b>{t.footer.studio}</b>
          <a href={home + '#fuer-creator'}>{t.nav.forCreators}</a>
          <a href={home + '#mitgliedschaft'}>{t.nav.membership}</a>
          <a href={home + '#preise'}>{t.nav.prices}</a>
          <a href={home + '#studio'}>{t.nav.studio}</a>
        </div>
        <div>
          <b>{t.footer.fans}</b>
          <a href={home + '#fuer-fans'}>{t.nav.forFans}</a>
          <Link href="/entdecken">{t.nav.discover}</Link>
          <AccountLink />
        </div>
        <div>
          <b>{t.footer.about}</b>
          <RoadmapLink />
          <a href="/hilfe">{help.label}</a>
          <Link href="/impressum">{t.footer.imprint}</Link>
          <Link href="/datenschutz">{t.footer.privacy}</Link>
          <Link href="/nutzungsbedingungen">{t.footer.terms}</Link>
          <Link href="/inhaltsrichtlinie">{t.footer.content}</Link>
        </div>
      </div>
      <div className={styles.footBottom}>
        <small>{onRoadmap ? t.roadmap.note : t.footer.examples}</small>
        <LanguageSwitch className={styles.languages} />
      </div>
      <div className={styles.footMark} aria-hidden="true">
        <Bars />
      </div>
    </footer>
  );
}
