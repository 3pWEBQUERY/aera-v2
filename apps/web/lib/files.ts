import type { Locale } from '@/messages';
import { api } from './api';

/** Kurzlebiger Link zu Audio oder Datei, nach Prüfung des Zugangs. */
export const linkTo = async (id: string) => (await api<{ url: string }>('POST', `/media/${id}/link`)).url;

/** «1,4 MB» */
export function fileSize(bytes: number, locale: Locale) {
  const [value, unit] =
    bytes < 1024 * 1024
      ? [Math.max(1, Math.round(bytes / 1024)), 'kilobyte']
      : [bytes / 1024 / 1024, 'megabyte'];
  return new Intl.NumberFormat(locale === 'de' ? 'de-CH' : 'en-GB', {
    style: 'unit',
    unit: unit as string,
    maximumFractionDigits: 1,
  }).format(value as number);
}

/** «3:42» oder «1:03:42» */
export function duration(ms: number) {
  const seconds = Math.round(ms / 1000);
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  if (!parts[0]) parts.shift();
  return parts.map((part, i) => (i ? String(part).padStart(2, '0') : part)).join(':');
}

/** Adresse eines Links, auch ohne «https://» eingegeben. Null, wenn es keine ist. */
export function linkAddress(text: string) {
  const value = text.trim();
  const url = URL.parse(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
  return url && /^https?:$/.test(url.protocol) && url.hostname.includes('.') ? url.href : null;
}
