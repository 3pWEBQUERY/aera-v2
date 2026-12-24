'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { matches, SEARCH_MIN } from '@/lib/search';
import { may } from '@/lib/team';
import type { Member, Page, PostDraft } from '@/lib/types';
import type { Messages } from '@/messages';
import { useArea, type Task } from '../area/area';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';

interface Hit {
  key: string;
  name: string;
  note?: string;
  icon: IconName;
  /** Führt auf eine Seite … */
  href?: string;
  /** … oder öffnet gleich den Editor. */
  task?: Task;
}
interface Found {
  query: string;
  posts: PostDraft[];
  people: Member[];
  failed: boolean;
}
const SHOWN = 5;
/** So lange wartet die Suche nach dem letzten Buchstaben. */
const PAUSE_MS = 200;

/** Wo eine Einstellung liegt. Nur für den Inhaber, dem Team genügen seine Bereiche. */
const SETTINGS: Record<keyof Messages['find']['settings'], string> = {
  profile: '/seite',
  visibility: '/studio/einstellungen',
  look: '/studio/design',
  postDisplay: '/studio/beitragsansicht',
  badge: '/studio/design',
  features: '/studio/einstellungen#settings-features',
  defaults: '/studio/einstellungen#settings-posts',
  video: '/studio/einstellungen',
  payout: '/studio/einstellungen#settings-account',
  discount: '/studio/angebote',
  messages: '/studio/postfach',
  invoices: '/studio/tarif',
  email: '/konto/profil',
  mode: '/konto/darstellung',
  notifications: '/konto/benachrichtigungen',
  factor: '/konto/sicherheit',
  devices: '/konto/geraete',
  cards: '/konto/zahlungsarten',
  privacy: '/konto/datenschutz',
};

/** Sucht in Inhalten, Mitgliedern und Einstellungen (SN-4). Jede Rolle findet nur, was sie auch öffnen darf. */
export function Find({
  areas,
  onClose,
}: {
  /** Bereiche, die gerade im Menü stehen. */
  areas: { key: string; name: string; href: string; icon: IconName }[];
  onClose: () => void;
}) {
  const { find: t, area, studio, members } = useMessages();
  const { data, open } = useArea();
  const { user } = data;
  const [text, setText] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const query = text.trim();
  const ready = query.length >= SEARCH_MIN;
  const editorial = may(user, 'editorial');
  const owner = !user.team;
  const people = owner && user.mfa_verified;

  useEffect(() => {
    if (!ready) return;
    let current = true;
    const search = async <T,>(path: string) =>
      (await api<Page<T>>('GET', `${path}?${new URLSearchParams({ query, limit: String(SHOWN) })}`)).items;
    const timer = setTimeout(async () => {
      const [posts, list] = await Promise.allSettled([
        editorial ? search<PostDraft>('/posts') : [],
        people ? search<Member>('/members') : [],
      ]);
      // Eine ältere Antwort darf eine neuere nicht überschreiben.
      if (!current) return;
      setFound({
        query,
        posts: posts.status === 'fulfilled' ? posts.value : [],
        people: list.status === 'fulfilled' ? list.value : [],
        failed: posts.status === 'rejected' || list.status === 'rejected',
      });
    }, PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, ready, editorial, people]);

  const result = ready ? found : null;
  const waiting = ready && result?.query !== query;
  const all = (path: string, name: string): Hit => ({
    key: 'all',
    name,
    icon: 'search',
    href: `${path}?${new URLSearchParams({ suche: query })}`,
  });
  const groups: [keyof typeof t.groups, Hit[]][] = !ready
    ? []
    : [
        [
          'posts',
          (result?.posts ?? []).map((post) => ({
            key: post.id,
            name: post.title || area.untitled,
            note: studio.status[post.status as keyof typeof studio.status],
            icon: 'posts',
            task: { kind: 'post', id: post.id, post },
          })),
        ],
        [
          'people',
          (result?.people ?? []).map((person) => ({
            key: person.user_id,
            name: person.name || person.email || members.noName,
            note: person.name ? (person.email ?? undefined) : undefined,
            icon: 'person',
            href: `/studio/mitglieder/${person.user_id}`,
          })),
        ],
        [
          'collections',
          data.collections
            .filter((item) => matches(query, item.title))
            .map((item) => ({
              key: item.id,
              name: item.title,
              icon: 'collections',
              href: '/studio/sammlungen',
            })),
        ],
        [
          'offers',
          owner
            ? [
                ...data.tiers.map((tier) => ({ ...tier, kind: 'tier' as const })),
                ...data.products.map((product) => ({ ...product, kind: 'product' as const })),
              ]
                .filter((item) => item.status !== 'archived' && matches(query, item.name))
                .map(({ id, name, kind }) => ({
                  key: id,
                  name,
                  note: t[kind],
                  icon: kind === 'tier' ? 'memberships' : 'shop',
                  task: { kind, id },
                }))
            : [],
        ],
        [
          'settings',
          [
            ...areas.filter((item) => matches(query, item.name)),
            ...(owner ? (Object.keys(SETTINGS) as (keyof typeof SETTINGS)[]) : [])
              .filter((key) => matches(query, ...t.settings[key]))
              .map((key) => ({
                key: `setting-${key}`,
                name: t.settings[key][0]!,
                icon: 'settings' as const,
                href: SETTINGS[key],
              })),
          ],
        ],
      ];
  const hits = groups
    .map(([key, list]): [typeof key, Hit[]] => [
      key,
      [
        ...list.slice(0, SHOWN),
        ...(key === 'posts' && list.length === SHOWN ? [all('/studio/beitraege', t.allPosts)] : []),
        ...(key === 'people' && list.length === SHOWN ? [all('/studio/mitglieder', t.allPeople)] : []),
      ],
    ])
    .filter(([, list]) => list.length > 0);
  const count = hits.reduce((sum, [, list]) => sum + list.filter((hit) => hit.key !== 'all').length, 0);

  return (
    <Dialog title={t.title} onClose={onClose}>
      <div
        ref={box}
        className="stack find"
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          const stops = [...box.current!.querySelectorAll<HTMLElement>('input, .hit')];
          const at = stops.indexOf(document.activeElement as HTMLElement);
          const next = stops[at + (event.key === 'ArrowDown' ? 1 : -1)];
          if (at < 0 || !next) return;
          event.preventDefault();
          next.focus();
        }}
      >
        <label className="vh" htmlFor="find-text">
          {t.label}
        </label>
        <input
          id="find-text"
          type="search"
          autoComplete="off"
          maxLength={120}
          placeholder={t.label}
          value={text}
          autoFocus
          onChange={({ target }) => setText(target.value)}
        />
        <p className="sub" role="status">
          {!ready ? t.hint : waiting ? t.searching : count ? t.found(count) : t.none(query)}
        </p>
        {result?.failed && !waiting && (
          <p className="err" role="alert">
            {t.failed}
          </p>
        )}
        {hits.map(([key, list]) => (
          <section key={key} aria-labelledby={`find-${key}`}>
            <h3 id={`find-${key}`}>{t.groups[key]}</h3>
            <ul>
              {list.map((hit) => {
                const body = (
                  <>
                    <Icon name={hit.icon} size={18} />
                    <span>
                      {hit.name}
                      {hit.note && <small>{hit.note}</small>}
                    </span>
                  </>
                );
                return (
                  <li key={hit.key}>
                    {hit.href ? (
                      <Link className="hit" href={hit.href} onClick={onClose}>
                        {body}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        className="hit"
                        onClick={() => {
                          onClose();
                          open(hit.task!);
                        }}
                      >
                        {body}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {ready && owner && !people && <p className="sub">{t.memberFactor}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {t.close}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
