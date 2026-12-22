import '@fontsource-variable/instrument-sans/wdth.css';
import '@fontsource/instrument-serif/400-italic.css';
import './globals.css';
import './area.css';
import './studio.css';
import type { Metadata, Viewport } from 'next';
import { I18nProvider } from '@/components/i18n';
import { getLocale } from '@/lib/server';
import { messages } from '@/messages';

export const metadata: Metadata = { title: { default: 'aera', template: '%s · aera' } };
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#17191d' },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale === 'de' ? 'de-CH' : 'en'}>
      <body>
        <a className="skip" href="#inhalt">
          {messages[locale].skip}
        </a>
        <I18nProvider locale={locale}>{children}</I18nProvider>
      </body>
    </html>
  );
}
