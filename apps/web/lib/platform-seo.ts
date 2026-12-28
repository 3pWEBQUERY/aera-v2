import 'server-only';
import { isLocale, PAGE_LOCALES, type PageLocale } from '@aera/core/translation';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { LOCALE_HEADER, webOrigin } from './config';
import { languageUrls } from './search-urls';
import { previewRobots } from './search-preview';
import { getLocale } from './server';

/** Bei einem Sprachwechsel oder Kampagnenlink bleibt die neutrale Adresse stabil. */
export async function platformUrls(url: string) {
  const locale = (await headers()).get(LOCALE_HEADER);
  return languageUrls(url, isLocale(locale) ? locale : null);
}

export async function platformMetadata(path: string, title: string, description: string): Promise<Metadata> {
  const [locale, alternates] = await Promise.all([getLocale(), platformUrls(webOrigin() + path)]);
  const image = {
    url: webOrigin() + '/vorschaubild?sprache=' + locale,
    width: 1200,
    height: 630,
    alt: 'Ovateo',
  };
  return {
    title: { absolute: title },
    description,
    alternates,
    robots: previewRobots,
    openGraph: {
      type: 'website',
      siteName: 'Ovateo',
      title,
      description,
      url: alternates.canonical,
      images: [image],
    },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export function platformData(locale: PageLocale, description: string, url: string) {
  const home = webOrigin() + '/';
  const publisher = { '@id': home + '#organization' };
  const site = { '@id': home + '#website' };
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', ...publisher, name: 'Ovateo', url: home, logo: home + 'app/icon-512.png' },
      { '@type': 'WebSite', ...site, name: 'Ovateo', url: home, publisher, inLanguage: PAGE_LOCALES },
      {
        '@type': 'WebPage',
        name: 'Ovateo',
        description,
        url,
        inLanguage: locale,
        isPartOf: site,
        about: publisher,
      },
    ],
  };
}
