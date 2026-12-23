import {
  LINK_BLOCKS_MAX,
  LINK_TITLE_MAX,
  networkOf,
  NETWORKS,
  SOCIALS_MAX,
  type Network,
} from '@aera/core/link-page';
import { webAddress } from '@aera/core/page';
import { newBlock, profileOf, toContent, type DraftBlock } from './link-blocks';

/** Was sich aus einer kopierten Seite übernehmen lässt. */
export interface Found {
  title: string;
  url: string;
  /** Gesetzt bei einem Profil ohne eigenen Text, also einem Zeichen in der Reihe der sozialen Profile. */
  network?: Network;
}

/** Anbieter solcher Seiten. Ihre eigenen Links, etwa zur Anmeldung, gehören nicht dem Creator. */
const SERVICES =
  /(^|\.)(linktr\.ee|linktree\.com|wonderlink\.de|wonder\.link|beacons\.(ai|page)|link\.me|lnk\.bio|bio\.link|campsite\.bio|taplink\.(cc|at)|carrd\.co)$/;

/** Rohe Funde ohne doppelte Adressen und ohne Links des Anbieters. */
function tidy(rows: { title: string; url: string }[]): Found[] {
  const seen = new Set<string>();
  return rows.flatMap(({ title: raw, url: input }) => {
    const profile = profileOf(input);
    const url = profile?.url ?? webAddress(input);
    if (!url || seen.has(url)) return [];
    const host = profile?.network === 'email' ? '' : new URL(url).hostname.replace(/^www\./, '');
    if (SERVICES.test(host)) return [];
    seen.add(url);
    const title = raw.replace(/\s+/g, ' ').trim().slice(0, LINK_TITLE_MAX);
    if (profile && !title) return [{ title: NETWORKS[profile.network].name, url, network: profile.network }];
    const network = networkOf(url);
    // «mailto:» gibt es nur als Profil.
    if (network === 'email') return [{ title: NETWORKS.email.name, url, network }];
    return [{ title: title || (network ? NETWORKS[network].name : host), url }];
  });
}

/** Links aus einer im Browser kopierten Seite. Nichts davon wird geladen oder ausgeführt. */
export function fromHtml(html: string): Found[] {
  const page = new DOMParser().parseFromString(html, 'text/html');
  return tidy(
    [...page.querySelectorAll('a[href]')].map((link) => {
      // Titel und Untertitel stehen oft in eigenen Zeilen; der Titel kommt zuerst.
      const texts: string[] = [];
      const walk = page.createTreeWalker(link, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const parent = walk.currentNode.parentElement;
        const text = walk.currentNode.textContent?.trim();
        if (text && !parent?.closest('style, script, svg')) texts.push(text);
      }
      return { title: texts[0] ?? '', url: link.getAttribute('href') ?? '' };
    }),
  );
}

/** Links aus gewöhnlichem Text: je Adresse ein Fund, davor oder in der Zeile darüber sein Titel. */
export function fromText(text: string): Found[] {
  let above = '';
  return tidy(
    text.split(/\r?\n/).flatMap((line) => {
      const [address] = line.match(/(https?:\/\/|mailto:)\S+/i) ?? [];
      const rest = (address ? line.replace(address, '') : line).replace(/^[\s:–—|-]+|[\s:–—|-]+$/g, '');
      if (!address) {
        // «mira.example/neu» ohne «https://» allein in einer Zeile
        if (/^\S+\.[a-z]{2,}(\/\S*)?$/i.test(rest)) {
          const title = above;
          above = '';
          return [{ title, url: rest }];
        }
        above = rest;
        return [];
      }
      const title = rest || above;
      above = '';
      return [{ title, url: address.replace(/[),.;]+$/, '') }];
    }),
  );
}

/** Adressen, die schon auf der Seite stehen. */
export const present = (blocks: DraftBlock[]) =>
  new Set(blocks.flatMap(({ draft }) => [draft.url, ...(draft.items ?? []).map((item) => item.url)]));

/** Hängt die gewählten Links an; Profile kommen in die Reihe der sozialen Profile. */
export function addFound(blocks: DraftBlock[], found: Found[]): DraftBlock[] {
  const profiles = found.flatMap(({ network, url }) => (network ? [{ network, url }] : []));
  let next = blocks;
  if (profiles.length) {
    const row = blocks.find((block) => block.kind === 'socials');
    const items = [...(row?.draft.items ?? []), ...profiles].slice(0, SOCIALS_MAX);
    if (row) {
      const draft = { ...row.draft, items };
      next = blocks.map((block) =>
        block === row ? { ...row, draft, content: toContent('socials', draft) ?? row.content } : block,
      );
    } else next = [...blocks.slice(0, 1), newBlock('socials', { items }), ...blocks.slice(1)];
  }
  const links = found
    .filter((item) => !item.network)
    .map(({ title, url }) => newBlock('link', { title, url }));
  // Neue Links stehen vor Angeboten und Beiträgen, so wie auf der bisherigen Seite.
  const at = next.findIndex(({ kind }) => kind !== 'header' && kind !== 'socials');
  const place = at < 0 ? next.length : at;
  return [...next.slice(0, place), ...links, ...next.slice(place)].slice(0, LINK_BLOCKS_MAX);
}

/** Nimmt das Übernehmen zurück. Was seither sonst geändert wurde, bleibt. */
export function removeFound(now: DraftBlock[], before: DraftBlock[], found: Found[]): DraftBlock[] {
  const old = new Set(before.map((block) => block.id));
  const urls = new Set(found.map((item) => item.url));
  const known = present(before);
  return now.flatMap((block) => {
    if (block.kind === 'socials' && old.has(block.id)) {
      const items = block.draft.items?.filter(({ url }) => !urls.has(url as string) || known.has(url));
      const draft = { ...block.draft, items };
      return [{ ...block, draft, content: toContent('socials', draft) ?? block.content }];
    }
    const added = !old.has(block.id) && (block.kind === 'socials' || urls.has(block.draft.url ?? ''));
    return added ? [] : [block];
  });
}
