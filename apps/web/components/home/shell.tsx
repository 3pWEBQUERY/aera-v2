'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { MEMBER_HOME } from '@/lib/paths';
import { setLocaleCookie, useLocale, useMessages } from '../i18n';
import { ExampleView, MenuView } from './dialogs';
import type { ExampleId } from './examples';
import styles from './Home.module.css';
import { useHydrated, useReducedMotion, useScrollFrame } from './motion';

export const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

/** Wer die Startseite ansieht: ohne Konto, mit Konto oder mit eigener Seite. */
export type Visitor = 'guest' | 'fan' | 'creator';
type View = ExampleId | 'menu';

const ShellContext = createContext<{
  visitor: Visitor;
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
    <ShellContext value={{ visitor, dialogOpen: view !== undefined, titleId, open: setView, close }}>
      <div className={styles.root} data-motion={reduced ? undefined : 'on'} suppressHydrationWarning>
        {/* Nur im HTML vom Server: Skripte, die React selbst zeichnet, laufen nicht. */}
        {!hydrated && (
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
  <Link className={cx(styles.word, className)} href="/" aria-label={useMessages().home.nav.home}>
    <Bars />
    Ovateo
  </Link>
);

/** Abschnitte der Seite, für Kopfleiste und Menü. */
export function SectionLinks({ onClick }: { onClick?: () => void }) {
  const t = useMessages().home.nav;
  return (
    <>
      <a href="#fuer-creator" onClick={onClick}>
        {t.forCreators}
      </a>
      <a href="#mitgliedschaft" onClick={onClick}>
        {t.membership}
      </a>
      <a href="#fuer-fans" onClick={onClick}>
        {t.forFans}
      </a>
      <a href="#preise" onClick={onClick}>
        {t.prices}
      </a>
      <a href="#studio" onClick={onClick}>
        {t.studio}
      </a>
      <Link href="/entdecken">{t.discover}</Link>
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
  const t = useMessages().home;
  const locale = useLocale();
  const router = useRouter();
  return (
    <footer className={styles.footer}>
      <div className={styles.footerNav}>
        <Wordmark className={styles.footWord} />
        <div>
          <b>{t.footer.studio}</b>
          <a href="#fuer-creator">{t.nav.forCreators}</a>
          <a href="#mitgliedschaft">{t.nav.membership}</a>
          <a href="#preise">{t.nav.prices}</a>
          <a href="#studio">{t.nav.studio}</a>
        </div>
        <div>
          <b>{t.footer.fans}</b>
          <a href="#fuer-fans">{t.nav.forFans}</a>
          <Link href="/entdecken">{t.nav.discover}</Link>
          <AccountLink />
        </div>
        <div>
          <b>{t.footer.about}</b>
          <Link href="/impressum">{t.footer.imprint}</Link>
          <Link href="/datenschutz">{t.footer.privacy}</Link>
          <Link href="/nutzungsbedingungen">{t.footer.terms}</Link>
          <Link href="/inhaltsrichtlinie">{t.footer.content}</Link>
        </div>
      </div>
      <div className={styles.footBottom}>
        <small>{t.footer.examples}</small>
        <div className={styles.languages} role="group" aria-label={t.footer.language}>
          {(['de', 'en'] as const).map((language) => (
            <button
              key={language}
              type="button"
              lang={language}
              aria-pressed={language === locale}
              onClick={() => {
                setLocaleCookie(language);
                router.refresh();
              }}
            >
              {language === 'de' ? 'Deutsch' : 'English'}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.footMark} aria-hidden="true">
        <Bars />
      </div>
    </footer>
  );
}
