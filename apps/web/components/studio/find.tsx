'use client';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { imagePath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import { marked, matches, SEARCH_MIN } from '@/lib/search';
import { may } from '@/lib/team';
import type { Collection, Course, Member, Page, PostDraft, Price, Product, Tier } from '@/lib/types';
import type { Messages } from '@/messages';
import { useArea, type Task } from '../area/area';
import { DialogTitle } from '../brand';
import { initials } from '../creator-page';
import { useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import { PostTag, Thumb, usePostTime } from './post-parts';

interface Hit {
  key: string;
  name: string;
  note?: string;
  /** Bild oder Zeichen am Anfang der Zeile. */
  sign: React.ReactNode;
  /** Stand oder Preis am Ende der Zeile. */
  aside?: React.ReactNode;
  /** Führt auf eine Seite … */
  href?: string;
  /** … oder öffnet gleich den Editor. */
  task?: Task;
}
interface Found {
  query: string;
  posts: PostDraft[];
  people: Member[];
  products: Product[];
  tiers: Tier[];
  collections: Collection[];
  courses: Course[];
  failed: boolean;
}
type Group = keyof Messages['find']['groups'];
/** So viele Treffer zeigt jede Gruppe, solange niemand eingrenzt. */
const SHOWN = 5;
/** So viele holt die Suche. Was darüber liegt, steht in den Listen der Bereiche. */
const LIMIT = 20;
/** So lange wartet die Suche nach dem letzten Buchstaben. */
const PAUSE_MS = 200;
/** Bereiche, die vor der ersten Eingabe zuerst kommen. */
const PLACES = ['inbox', 'people', 'income', 'stats', 'offers', 'design'];
const PLACES_SHOWN = 6;
const LATEST_SHOWN = 3;

/** Wo eine Einstellung liegt. Nur für den Inhaber, dem Team genügen seine Bereiche. */
const SETTINGS: Record<keyof Messages['find']['settings'], string> = {
  profile: '/seite',
  visibility: '/studio/einstellungen',
  look: '/studio/design',
  postDisplay: '/studio/beitragsansicht',
  avatars: '/studio/avatare',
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

const Sign = ({ name }: { name: IconName }) => (
  <span className="hit-sign">
    <Icon name={name} />
  </span>
);

/**
 * Die Option, zu der eine Pfeiltaste führt: nach oben und unten die nächste Zeile, darin die nächstgelegene.
 * Vor der ersten Eingabe stehen die Vorschläge nebeneinander, darum zählt ihre Lage und nicht nur die Reihenfolge.
 */
function neighbour(options: HTMLElement[], from: HTMLElement | undefined, key: string) {
  const step = key === 'ArrowDown' || key === 'ArrowRight' ? 1 : -1;
  const end = step > 0 ? options[0] : options.at(-1);
  if (!from) return end;
  if (key === 'ArrowLeft' || key === 'ArrowRight') return options[options.indexOf(from) + step] ?? end;
  const place = (option: HTMLElement) => {
    const { left, top } = option.getBoundingClientRect();
    return { option, left, top };
  };
  const here = place(from);
  const ahead = options.map(place).filter(({ top }) => (top - here.top) * step > 1);
  if (!ahead.length) return end;
  const row = Math.min(...ahead.map(({ top }) => Math.abs(top - here.top)));
  return ahead
    .filter(({ top }) => Math.abs(top - here.top) < row + 1)
    .sort((a, b) => Math.abs(a.left - here.left) - Math.abs(b.left - here.left))[0]!.option;
}

/**
 * Sucht in Inhalten, Mitgliedern und Einstellungen (SN-4). Jede Rolle findet nur, was sie auch öffnen darf.
 * Der Fokus bleibt im Suchfeld; die Pfeiltasten bewegen die Auswahl in der Liste.
 */
export function Find({
  areas,
  onClose,
}: {
  /** Bereiche, die gerade im Menü stehen. */
  areas: { key: string; name: string; href: string; icon: IconName; group?: string }[];
  onClose: () => void;
}) {
  const { find: t, area, studio, members } = useMessages();
  const { data, open } = useArea();
  const { user, creator } = data;
  const [text, setText] = useState('');
  const [result, setFound] = useState<Found | null>(null);
  const [latest, setLatest] = useState<PostDraft[]>(data.posts);
  const [attempt, setAttempt] = useState(0);
  const [only, setOnly] = useState<Group | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  /** Der Druck begann neben dem Fenster. Wer Text markiert und draussen loslässt, will nicht schliessen. */
  const outside = useRef(false);
  const id = useId();
  const postTime = usePostTime();
  const query = text.trim();
  const ready = query.length >= SEARCH_MIN;
  const editorial = may(user, 'editorial');
  const owner = !user.team;
  const people = owner && user.mfa_verified;
  const remote = editorial || people;

  useEffect(() => {
    const box = dialog.current;
    box?.showModal();
    return () => box?.close();
  }, []);
  const loaded = data.loaded.includes('posts');
  useEffect(() => {
    if (!editorial || loaded) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
    api<Page<PostDraft>>('GET', '/posts?limit=5', undefined, undefined, false, signal)
      .then((page) => {
        if (!signal.aborted) setLatest(page.items);
      })
      .catch(() => {
        /* Vorschläge sind optional. */
      });
    return () => controller.abort();
  }, [editorial, loaded]);

  useEffect(() => {
    if (!ready || !remote) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
      const params = new URLSearchParams({ query, limit: String(LIMIT) });
      let failed = false;
      const search = async <T,>(path: string, allowed: boolean): Promise<T[]> => {
        if (!allowed) return [];
        try {
          return (await api<Page<T>>('GET', path + '?' + params, undefined, undefined, false, signal)).items;
        } catch {
          failed = true;
          return [];
        }
      };
      const [posts, list, tiers, products, courses, collections] = await Promise.all([
        search<PostDraft>('/posts', editorial),
        search<Member>('/members', people),
        search<Tier>('/tiers', owner),
        search<Product>('/products', owner),
        search<Course>('/courses', owner),
        search<Collection>('/collections', editorial),
      ]);
      if (!controller.signal.aborted)
        setFound({ query, posts, people: list, tiers, products, courses, collections, failed });
    }, PAUSE_MS);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, ready, remote, editorial, people, owner, attempt]);

  const found = result?.query === query ? result : null;
  const waiting = ready && remote && !found;

  const postHit = (post: PostDraft): Hit => ({
    key: post.id,
    name: post.title || area.untitled,
    note: [studio.type[post.type], postTime(post)].filter(Boolean).join(', '),
    sign: <Thumb post={post} />,
    aside: <PostTag status={post.status} />,
    task: { kind: 'post', id: post.id, post },
  });
  const placeHit = ({ key, name, href, icon, group }: (typeof areas)[number]): Hit => ({
    key,
    name,
    href,
    sign: <Sign name={icon} />,
    note: ready ? group : undefined,
  });
  const create = (
    [
      ['post', 'writing', editorial],
      ['tier', 'memberships', owner],
      ['product', 'shop', owner],
    ] as const
  )
    .filter(([, , allowed]) => allowed)
    .map(([kind, icon]) => ({
      words: t.create[kind],
      hit: { key: kind, name: t.create[kind][0]!, sign: <Sign name={icon} />, task: { kind } } as Hit,
    }));
  const price = (prices: Price[]) => {
    const own = prices.find((p) => p.currency === creator.default_currency && p.billing_interval !== 'year');
    return own && <span className="hit-price">{formatPrice(own.amount_minor, own.currency)}</span>;
  };
  const settingHit = (key: keyof typeof SETTINGS): Hit => {
    const href = SETTINGS[key];
    const home = areas.find((item) => item.href === href.split('#')[0]);
    const account = href.startsWith('/konto');
    return {
      key: `setting-${key}`,
      name: t.settings[key][0]!,
      note: account ? studio.account : href === '/seite' ? area.page : home?.name,
      sign: <Sign name={account ? 'person' : href === '/seite' ? 'page' : (home?.icon ?? 'settings')} />,
      href,
    };
  };

  const search = (): [Group, Hit[]][] => [
    ['posts', (found?.posts ?? []).map(postHit)],
    [
      'people',
      (found?.people ?? []).map((person) => {
        const tier = data.tiers.find((item) => item.id === person.tier_id)?.name;
        const name = person.name || person.email || members.noName;
        return {
          key: person.user_id,
          name,
          note: person.name ? (person.email ?? undefined) : undefined,
          sign: (
            <span className="hit-sign round" aria-hidden="true">
              {person.avatar ? <img src={imagePath(person.avatar)} alt="" /> : initials(name)}
            </span>
          ),
          aside: (
            <span
              className={`tag ${{ active: 'plan', past_due: 'warn' }[person.status as string] ?? 'calm'}`}
            >
              {(person.status === 'active' && tier) || members.status[person.status]}
            </span>
          ),
          href: `/studio/mitglieder/${person.user_id}`,
        };
      }),
    ],
    [
      'collections',
      (found?.collections ?? []).map((item) => ({
        key: item.id,
        name: item.title,
        note: t[item.kind],
        sign: <Sign name="collections" />,
        href: '/studio/sammlungen',
      })),
    ],
    [
      'offers',
      owner
        ? [
            ...(found?.tiers ?? []).map((tier) => ({ ...tier, tier, kind: 'tier' as const, cover: null })),
            ...(found?.products ?? []).map((product) => ({ ...product, product, kind: 'product' as const })),
            ...(found?.courses ?? []).map((course) => ({ ...course, kind: 'course' as const })),
          ]
            .filter((item) => item.status !== 'archived')
            .map((entry) => {
              const { id, name, kind, cover, status, prices } = entry;
              return {
                key: id,
                name,
                note: t[kind],
                sign: cover ? (
                  <span className="art">
                    <img src={imagePath(cover)} alt="" />
                  </span>
                ) : (
                  <Sign
                    name={({ tier: 'memberships', product: 'shop', course: 'education' } as const)[kind]}
                  />
                ),
                aside: status === 'published' ? price(prices) : <PostTag status={status} />,
                ...(kind === 'course'
                  ? { href: `/studio/kurse/${id}` }
                  : {
                      task:
                        kind === 'tier'
                          ? { kind, id, tier: entry.tier }
                          : { kind, id, product: entry.product },
                    }),
              };
            })
        : [],
    ],
    ['create', create.filter(({ words }) => matches(query, ...words)).map(({ hit }) => hit)],
    [
      'settings',
      [
        ...areas.filter((item) => matches(query, item.name, item.group ?? '')).map(placeHit),
        ...(owner ? (Object.keys(SETTINGS) as (keyof typeof SETTINGS)[]) : [])
          .filter((key) => matches(query, ...t.settings[key]))
          .map(settingHit),
      ],
    ],
  ];
  const groups = ready ? search().filter(([, list]) => list.length > 0) : [];
  const count = groups.reduce((sum, [, list]) => sum + list.length, 0);
  const more = groups.some(
    ([key, list]) =>
      (key === 'posts' || key === 'people' || key === 'collections' || key === 'offers') &&
      list.length >= LIMIT,
  );
  // Fällt die gewählte Gruppe mit der nächsten Eingabe weg, stehen wieder alle da.
  const chosen = groups.find(([key]) => key === only)?.[0] ?? null;

  interface Section {
    key: string;
    title: string;
    look: 'rows' | 'tiles' | 'places';
    hits: Hit[];
  }
  const all = (path: string, name: string): Hit => ({
    key: 'all',
    name,
    sign: <Sign name="search" />,
    href: `${path}?${new URLSearchParams({ suche: query })}`,
  });
  const sections: Section[] = ready
    ? groups
        .filter(([key]) => !chosen || key === chosen)
        .map(([key, list]) => {
          const part = chosen ? list : list.slice(0, SHOWN);
          const cut = part.length < list.length || list.length === LIMIT;
          return {
            key,
            title: t.groups[key],
            look: 'rows',
            hits: [
              ...part,
              ...(cut && key === 'posts' ? [all('/studio/beitraege', t.allPosts)] : []),
              ...(cut && key === 'people' ? [all('/studio/mitglieder', t.allPeople)] : []),
            ],
          };
        })
    : [
        { key: 'create', title: t.groups.create, look: 'tiles' as const, hits: create.map(({ hit }) => hit) },
        {
          key: 'latest',
          title: t.latest,
          look: 'rows' as const,
          hits: latest
            .filter((post) => post.status !== 'blocked')
            .slice(0, LATEST_SHOWN)
            .map(postHit),
        },
        {
          key: 'places',
          title: t.places,
          look: 'places' as const,
          hits: areas
            .filter((item) => item.key !== 'start')
            .map((item, at) => ({
              item,
              rank: PLACES.includes(item.key) ? PLACES.indexOf(item.key) : 100 + at,
            }))
            .sort((a, b) => a.rank - b.rank)
            .slice(0, PLACES_SHOWN)
            .map(({ item }) => placeHit(item)),
        },
      ].filter(({ hits }) => hits.length > 0);
  const optionId = (section: Section, hit: Hit) => `${id}-${section.key}-${hit.key}`;
  const ids = sections.flatMap((section) => section.hits.map((hit) => optionId(section, hit)));
  // Beim Suchen ist der erste Treffer gewählt, die Eingabetaste öffnet ihn sofort.
  const current = active && ids.includes(active) ? active : ready ? (ids[0] ?? null) : null;

  const change = (value: string) => {
    setText(value);
    setActive(null);
    // Sonst stünden bei der nächsten Suche kurz die Treffer der letzten da.
    if (value.trim().length < SEARCH_MIN) {
      setFound(null);
      setOnly(null);
    }
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    const { key } = event;
    if (key === 'Escape' || (key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey))) {
      event.preventDefault();
      onClose();
      return;
    }
    if (key === 'Enter' && event.target === input.current) {
      event.preventDefault();
      if (current) document.getElementById(current)?.click();
      return;
    }
    const sideways = key === 'ArrowLeft' || key === 'ArrowRight';
    // Mit Text im Feld bewegen links und rechts den Cursor.
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || (sideways && (text || !current)))
      return;
    if (!sideways && key !== 'ArrowDown' && key !== 'ArrowUp') return;
    const options = [...dialog.current!.querySelectorAll<HTMLElement>('[role="option"]')];
    const next = neighbour(
      options,
      options.find((option) => option.id === current),
      key,
    );
    if (!next) return;
    event.preventDefault();
    input.current?.focus();
    setActive(next.id);
    next.scrollIntoView({ block: 'nearest' });
  };

  const option = (section: Section, hit: Hit) => {
    const own = optionId(section, hit);
    const props = {
      id: own,
      role: 'option',
      tabIndex: -1,
      className: 'hit',
      'aria-selected': own === current,
      onPointerMove: () => {
        if (own !== current) setActive(own);
      },
      // Der Fokus bleibt im Suchfeld.
      onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
    } as const;
    const body = (
      <>
        {hit.sign}
        <span className="hit-text">
          <span className="hit-name">
            {ready && hit.key !== 'all'
              ? marked(query, hit.name).map((part, at) =>
                  part.hit ? <mark key={at}>{part.text}</mark> : part.text,
                )
              : hit.name}
          </span>
          {hit.note && <small>{hit.note}</small>}
        </span>
        {hit.aside}
      </>
    );
    return hit.href ? (
      <Link key={hit.key} {...props} href={hit.href} onClick={onClose}>
        {body}
      </Link>
    ) : (
      <button
        key={hit.key}
        type="button"
        {...props}
        onClick={() => {
          onClose();
          open(hit.task!);
        }}
      >
        {body}
      </button>
    );
  };

  const nothing = ready && !waiting && count === 0;
  return (
    <dialog
      ref={dialog}
      className="find"
      aria-label={t.title}
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={onClose}
      onPointerDown={(event) => {
        outside.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (outside.current && event.target === event.currentTarget) onClose();
      }}
    >
      <DialogTitle title={t.title} />
      <div className="find-head" data-busy={waiting || undefined}>
        <Icon name="search" size={22} />
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-label={t.label}
          aria-autocomplete="list"
          aria-expanded={ids.length > 0}
          aria-controls={ids.length > 0 ? `${id}-list` : undefined}
          aria-activedescendant={current ?? undefined}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={120}
          placeholder={t.placeholder}
          value={text}
          autoFocus
          onChange={({ target }) => change(target.value)}
        />
        {text && (
          <button
            type="button"
            className="icon-btn"
            aria-label={t.clear}
            onClick={() => {
              change('');
              input.current?.focus();
            }}
          >
            <Icon name="close" size={16} />
          </button>
        )}
        <button type="button" className="find-close" onClick={onClose}>
          <kbd aria-hidden="true">esc</kbd>
          <span>{t.close}</span>
        </button>
      </div>
      {groups.length > 1 && (
        <div className="find-filter" role="group" aria-label={t.filter}>
          <button type="button" aria-pressed={!chosen} onClick={() => setOnly(null)}>
            {t.all}
          </button>
          {groups.map(([key, list]) => (
            <button key={key} type="button" aria-pressed={key === chosen} onClick={() => setOnly(key)}>
              {t.groups[key]}
              <small>
                {list.length}
                {(key === 'posts' || key === 'people') && list.length === LIMIT && '+'}
              </small>
            </button>
          ))}
        </div>
      )}
      <div role="status" className={nothing ? 'find-none' : text && !ready ? 'find-note' : 'vh'}>
        {!ready ? (
          t.hint
        ) : waiting ? (
          t.searching
        ) : count ? (
          t.found(count, more)
        ) : (
          <>
            <Icon name="search" size={24} />
            <strong>{t.none(query)}</strong>
            <span>{t.noneTip}</span>
          </>
        )}
      </div>
      {ready && !waiting && found?.failed && (
        <div className="find-note err" role="alert">
          {t.failed}
          <button
            type="button"
            className="btn small"
            onClick={() => {
              setFound(null);
              setAttempt(attempt + 1);
              input.current?.focus();
            }}
          >
            {t.retry}
          </button>
        </div>
      )}
      {waiting && (!found || !count) && (
        <div className="find-wait" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      )}
      {ids.length > 0 && (
        <div id={`${id}-list`} className="find-list" role="listbox" aria-label={ready ? t.results : t.title}>
          {sections.map((section) => (
            <div
              key={section.key}
              role="group"
              aria-labelledby={`${id}-title-${section.key}`}
              className={section.look}
            >
              <div id={`${id}-title-${section.key}`} className="find-title">
                {section.title}
              </div>
              {section.hits.map((hit) => option(section, hit))}
            </div>
          ))}
        </div>
      )}
      {ready && owner && !people && (
        <p className="find-lock">
          <Icon name="lock" size={16} />
          <span>{t.memberFactor}</span>
          <Link href="/konto/sicherheit" onClick={onClose}>
            {t.setUpFactor}
          </Link>
        </p>
      )}
      {ids.length > 0 && (
        <div className="find-keys" aria-hidden="true">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd>
            {t.keys.choose}
          </span>
          <span>
            <kbd>↵</kbd>
            {t.keys.open}
          </span>
        </div>
      )}
    </dialog>
  );
}
