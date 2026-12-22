'use client';
import { useRouter } from 'next/navigation';
import { createContext, useContext } from 'react';
import { messages, type Locale } from '@/messages';

const LocaleContext = createContext<Locale>('de');

export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}
export const useLocale = () => useContext(LocaleContext);
export const useMessages = () => messages[useLocale()];

export function setLocaleCookie(locale: Locale) {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `locale=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

export function LanguageSwitch() {
  const router = useRouter();
  const other = useLocale() === 'de' ? 'en' : 'de';
  return (
    <button
      type="button"
      className="btn quiet gate-foot"
      lang={other}
      onClick={() => {
        setLocaleCookie(other);
        router.refresh();
      }}
    >
      {useMessages().switchLanguage}
    </button>
  );
}
