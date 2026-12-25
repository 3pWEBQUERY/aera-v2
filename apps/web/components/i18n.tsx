'use client';
import { languageNames, PAGE_LOCALES } from '@aera/core/translation';
import { useRouter } from 'next/navigation';
import { createContext, use, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { loadMessages, type Locale, type Messages } from '@/messages';
import { de } from '@/messages/de';
import { Icon } from './icons';
import { useHydrated } from './use-hydrated';
import styles from './LanguageSwitch.module.css';

const LocaleContext = createContext<Locale>('de');
const AutomaticContext = createContext(true);
const MessagesContext = createContext<Messages | null>(null);

export function I18nProvider({
  locale,
  automatic,
  children,
}: {
  locale: Locale;
  automatic: boolean;
  children: React.ReactNode;
}) {
  // Die Standardsprache ist synchron verfügbar, damit Eingaben sofort verarbeitet werden.
  const messages = locale === 'de' ? de : use(loadMessages(locale));
  return (
    <LocaleContext value={locale}>
      <AutomaticContext value={automatic}>
        <MessagesContext value={messages}>{children}</MessagesContext>
      </AutomaticContext>
    </LocaleContext>
  );
}
export const useLocale = () => useContext(LocaleContext);
export const useAutomaticLocale = () => useContext(AutomaticContext);
export function useMessages() {
  const messages = useContext(MessagesContext);
  if (!messages) throw new Error('I18nProvider fehlt');
  return messages;
}

export function setLocaleCookie(locale: Locale | 'auto') {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `locale=${locale}; Path=/; Max-Age=${locale === 'auto' ? 0 : 31536000}; SameSite=Lax${secure}`;
}

export function LanguageOptions() {
  return PAGE_LOCALES.map((key) => (
    <option key={key} value={key} lang={key}>
      {languageNames[key]}
    </option>
  ));
}

const normalized = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

function LanguageDialog({ close, published }: { close: () => void; published?: Locale[] }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const locale = useLocale();
  const automatic = useAutomaticLocale();
  const { language: t, home } = useMessages();
  const [search, setSearch] = useState('');
  const names = new Intl.DisplayNames(locale, { type: 'language' });
  const filter = normalized(search.trim());
  const options = PAGE_LOCALES.filter((key) =>
    normalized([key, languageNames[key], names.of(key)].join(' ')).includes(filter),
  );

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  function dismiss() {
    ref.current?.close();
    close();
  }

  function choose(key: Locale | 'auto') {
    setLocaleCookie(key);
    dismiss();
    // Bei einem direkten Link darf der Parameter die neue Auswahl nicht beim nächsten Laden überschreiben.
    const url = new URL(location.href);
    if (published || url.searchParams.has('sprache')) {
      if (published && key !== 'auto') url.searchParams.set('sprache', key);
      else url.searchParams.delete('sprache');
      if (url.href !== location.href) {
        location.replace(url);
        return;
      }
    }
    router.refresh();
  }

  return (
    <dialog
      ref={ref}
      className={styles.sheet}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <div className={styles.inner}>
        <header>
          <h2 id={id}>{t.title}</h2>
          <button type="button" className={styles.close} aria-label={home.close} onClick={dismiss}>
            <Icon name="close" />
          </button>
        </header>
        <label className={styles.search}>
          <Icon name="search" size={19} />
          <input
            type="search"
            aria-label={t.search}
            placeholder={t.search}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && options.length === 1) choose(options[0]!);
            }}
          />
        </label>
        <div className={styles.grid}>
          {!filter && (
            <button
              type="button"
              className={styles.option}
              aria-pressed={automatic}
              onClick={() => choose('auto')}
            >
              <span className={styles.device}>
                <Icon name="device" size={21} />
              </span>
              <span>
                {t.auto}
                <small>{automatic ? languageNames[locale] : t.follow}</small>
              </span>
              {automatic && <Icon name="ok" size={19} />}
            </button>
          )}
          {options.map((key) => {
            const active = !automatic && key === locale;
            const name = names.of(key);
            return (
              <button
                type="button"
                className={styles.option}
                key={key}
                aria-pressed={active}
                onClick={() => choose(key)}
              >
                <img
                  className={styles.flag}
                  src={`/flags/${key === 'en' ? 'gb' : key}.png`}
                  width={28}
                  height={28}
                  alt=""
                />
                <span>
                  <span lang={key}>{languageNames[key]}</span>
                  {name && normalized(name) !== normalized(languageNames[key]) && <small>{name}</small>}
                </span>
                {active && <Icon name="ok" size={19} />}
              </button>
            );
          })}
        </div>
        {!options.length && <p role="status">{t.empty}</p>}
        {published && <p>{t.original}</p>}
      </div>
    </dialog>
  );
}

export function LanguageSwitch({
  className = 'btn quiet gate-foot',
  compact,
  published,
}: {
  className?: string;
  compact?: boolean;
  published?: Locale[];
}) {
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const ready = useHydrated();
  const trigger = useRef<HTMLButtonElement>(null);
  const label = useMessages().home.footer.language;
  return (
    <>
      <button
        ref={trigger}
        disabled={!ready}
        type="button"
        className={`${styles.trigger} ${className}`}
        aria-haspopup="dialog"
        aria-label={`${label} · ${languageNames[locale]}`}
        onClick={() => setOpen(true)}
      >
        <Icon name="globe" size={18} />
        {!compact && (
          <>
            <span>{languageNames[locale]}</span>
            <Icon name="down" size={15} />
          </>
        )}
      </button>
      {open &&
        createPortal(
          <LanguageDialog
            close={() => {
              setOpen(false);
              trigger.current?.focus({ preventScroll: true });
            }}
            published={published}
          />,
          document.body,
        )}
    </>
  );
}
