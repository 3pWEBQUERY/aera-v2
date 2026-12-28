const SEARCH = 'https://www.namecheap.com/domains/domain-name-search/';

/** Die Empfehlung funktioniert auch ohne Partnerprogramm. Keine Creator-Daten an den Link anhängen. */
export function namecheapLink(affiliateUrl: string | undefined) {
  const url = affiliateUrl && URL.parse(affiliateUrl);
  if (url && url.protocol === 'https:' && !url.username && !url.password && url.href !== SEARCH) {
    return { href: url.href, sponsored: true };
  }
  return { href: SEARCH, sponsored: false };
}
