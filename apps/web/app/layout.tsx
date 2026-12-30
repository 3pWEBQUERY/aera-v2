import { htmlLocale, isLocale } from '@aera/core/translation';
import '@fontsource-variable/instrument-sans/wdth.css';
import '@fontsource/instrument-serif/400-italic.css';
import './globals.css';
import './shop.css';
import './area.css';
import './comments.css';
import './forum.css';
import './studio.css';
import './banner.css';
import './inbox.css';
import './chat.css';
import './alerts.css';
import './looks.css';
import './design.css';
import './website.css';
import './avatars.css';
import './post-views.css';
import './links.css';
import './calls.css';
import './courses.css';
import './offers.css';
import './fan.css';
import './fan-overviews.css';
import './channels.css';
import './growth.css';
import './goals.css';
import './highlights.css';
import './football.css';
import './football-players.css';
import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import { AstraProvider } from '@/components/astra/assistant';
import { I18nProvider } from '@/components/i18n';
import { SidebarProvider } from '@/components/sidebar';
import { SystemMessages } from '@/components/system-messages';
import { WebApp } from '@/components/web-app';
import { InputMode } from '@/components/input-mode';
import { creatorHost, LOCALE_HEADER, webOrigin } from '@/lib/config';
import { getColorMode, getLocale, getUser } from '@/lib/server';
import { SIDEBAR_COOKIE } from '@/lib/sidebar';
import { loadMessages } from '@/messages';

/** Auf der Hauptdomain und nicht unter name.<Domain> oder einer eigenen Domain. */
const onMainDomain = async () => (await headers()).get('host')?.toLowerCase() === creatorHost();

/** Installieren lässt sich nur die Plattform, nicht die Seite eines Creators (F-8). */
export async function generateMetadata(): Promise<Metadata> {
  return {
    title: { default: 'Ovateo', template: '%s · Ovateo' },
    ...((await onMainDomain()) && {
      manifest: '/app.webmanifest',
      appleWebApp: { capable: true, title: 'Ovateo' },
    }),
  };
}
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
  const [main, signedIn] = [await onMainDomain(), (await cookies()).has('session')];
  // Antwortet die API gerade nicht, ist offen, wer angemeldet ist. Dann bleibt die Leseliste auf dem Gerät.
  const platform =
    main ||
    (await headers())
      .get('host')
      ?.toLowerCase()
      .endsWith('.' + creatorHost());
  const user = platform && signedIn ? await getUser().catch(() => undefined) : null;
  return (
    <html lang={htmlLocale(locale)} data-theme={mode}>
      <body>
        <InputMode />
        {main && <WebApp origin={webOrigin()} userId={user?.mfa_required ? undefined : user && user.id} />}
        <a className="skip" href="#inhalt">
          {(await loadMessages(locale)).skip}
        </a>
        <SystemMessages />
        <I18nProvider
          locale={locale}
          automatic={
            !isLocale((await cookies()).get('locale')?.value) && !(await headers()).has(LOCALE_HEADER)
          }
        >
          <AstraProvider
            creator={user && !user.team && !user.mfa_required ? user.creator_id : null}
            origin={webOrigin()}
          >
            <SidebarProvider initial={(await cookies()).get(SIDEBAR_COOKIE)?.value}>
              {children}
            </SidebarProvider>
          </AstraProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
