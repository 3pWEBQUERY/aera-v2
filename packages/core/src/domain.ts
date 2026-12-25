import { z } from 'zod';

/** Eigene Domain eines Creators (S-2). Ohne Node, damit auch der Browser prüfen kann. */

export const DOMAINS_MAX = 5;
/** Unter diesem Namen steht der Eintrag, der die Domain bestätigt. */
export const VERIFY_LABEL = '_ovateo';
/** So hiess der Eintrag, als die Plattform noch aera hiess. Er gilt weiter. */
export const VERIFY_LABEL_BEFORE = '_aera';

/** Was an den DNS-Einträgen nicht stimmt. */
export const DOMAIN_PROBLEMS = ['no_record', 'wrong_target', 'ipv6', 'no_txt', 'caa', 'certificate'] as const;
export type DomainProblem = (typeof DOMAIN_PROBLEMS)[number];

/** «https://Mira.ch/» wird zu «mira.ch», Umlaute zur Schreibweise im DNS. Ergibt null, wenn es keine Domain ist. */
export function hostname(input: string): string | null {
  const text = input
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/[/?#].*$/, '')
    .replace(/\.$/, '');
  if (!text || /[\s:@\\%]/.test(text) || !URL.canParse(`http://${text}`)) return null;
  const host = new URL(`http://${text}`).hostname;
  const labels = host.split('.');
  const valid =
    host.length <= 253 &&
    labels.length >= 2 &&
    labels.every((label) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) &&
    /^([a-z]{2,}|xn--[a-z0-9-]+)$/.test(labels.at(-1)!) &&
    !['localhost', 'local', 'internal', 'invalid', 'onion', 'arpa'].includes(labels.at(-1)!);
  return valid ? host : null;
}
export const hostnameSchema = z
  .string()
  .max(300)
  .transform((value, ctx) => {
    const host = hostname(value);
    if (host) return host;
    ctx.addIssue({ code: 'custom', message: 'ist keine Domain' });
    return z.NEVER;
  });

/** Endungen aus zwei Teilen, etwa «co.uk». Genügt für die Anleitung; geprüft wird immer der echte Eintrag. */
const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'ac', 'gv', 'or', 'gov', 'edu']);
/** Steht die Domain für sich, ohne Namen davor? Dort erlaubt das DNS keinen CNAME. */
export function isApex(host: string) {
  const labels = host.split('.');
  return (
    labels.length === 2 || (labels.length === 3 && labels[2]!.length === 2 && SECOND_LEVEL.has(labels[1]!))
  );
}

/** Namecheap ergänzt die registrierte Domain im Host-Feld selbst. */
export function relativeDnsName(name: string) {
  const labels = name.split('.');
  const count = labels.length >= 3 && isApex(labels.slice(-3).join('.')) ? 3 : 2;
  return labels.slice(0, -count).join('.') || '@';
}

/** Adresse der Seite auf einer eigenen Domain. Protokoll und Port bleiben die der Plattform. */
export function domainUrl(origin: string, host: string) {
  const url = new URL(origin);
  url.hostname = host;
  return url.origin;
}
