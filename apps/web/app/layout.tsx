import '@fontsource-variable/instrument-sans/wdth.css';
import '@fontsource/instrument-serif/400-italic.css';
import './globals.css';
import './area.css';
import './comments.css';
import './studio.css';
import './banner.css';
import './inbox.css';
import './alerts.css';
import './looks.css';
import './design.css';
import './links.css';
import './fan.css';
import './channels.css';
import type { Metadata, Viewport } from 'next';
import { I18nProvider } from '@/components/i18n';
import { SystemMessages } from '@/components/system-messages';
import { InputMode } from '@/components/input-mode';
import { getColorMode, getLocale } from '@/lib/server';
import { messages } from '@/messages';

export const metadata: Metadata = { title: { default: 'aera', template: '%s · aera' } };
const BAR = { light: '#ffffff', dark: '#17191d' };
export async function generateViewport(): Promise<Viewport> {
  const mode = await getColorMode();
  return {
    themeColor:
      mode === 'auto'
        ? (['light', 'dark'] as const).map((scheme) => ({
            media: `(prefers-color-scheme: ${scheme})`,
            color: BAR[scheme],
          }))
        : BAR[mode],
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, mode] = await Promise.all([getLocale(), getColorMode()]);
  return (
    <html lang={locale === 'de' ? 'de-CH' : 'en'} data-theme={mode}>
      <body>
        <InputMode />
        <a className="skip" href="#inhalt">
          {messages[locale].skip}
        </a>
        <SystemMessages />
        <I18nProvider locale={locale}>{children}</I18nProvider>
      </body>
    </html>
  );
}
