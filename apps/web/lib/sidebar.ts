/** Name des Cookies. Es ist ein Cookie, damit schon der Server die Leiste richtig zeichnet und nichts springt. */
export const SIDEBAR_COOKIE = 'sidebar';

/** Was jemand an der Seitenleiste umgestellt hat. Ohne Eintrag gilt für eine Kategorie der Anfangszustand. */
export interface SidebarState {
  /** Eingeklappt auf eine schmale Leiste mit Symbolen. */
  rail: boolean;
  /** Kategorien, die jemand selbst auf- oder zugeklappt hat. */
  groups: Record<string, boolean>;
}

/** Form im Cookie: «rail.contents-0.sales-1». Unbekanntes fällt weg. */
export function readSidebar(value = ''): SidebarState {
  const parts = value.split('.');
  return {
    rail: parts.includes('rail'),
    groups: Object.fromEntries(
      parts.flatMap((part) => {
        const [, key, open] = /^([a-z]{1,20})-([01])$/.exec(part) ?? [];
        return key ? [[key, open === '1']] : [];
      }),
    ),
  };
}
export const writeSidebar = ({ rail, groups }: SidebarState) =>
  [...(rail ? ['rail'] : []), ...Object.entries(groups).map(([key, open]) => `${key}-${open ? 1 : 0}`)].join(
    '.',
  );
