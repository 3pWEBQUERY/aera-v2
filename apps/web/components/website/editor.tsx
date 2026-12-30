'use client';
import { useState, useRef, useEffect, useCallback } from 'react';
import {
  extraSections,
  layoutSections,
  managedAreas,
  localTargets,
  publicationIssue,
  website,
  type Destination,
  type Block,
  type EditorState,
  type PublishedWebsite,
  type Website,
  type WebPage,
} from '@aera/core/website';
import { api, ApiError } from '@/lib/api';
import { pageLook, websiteTheme } from '@/lib/color';
import { hostOf } from '@/lib/images';
import type { PostView, PublicPage } from '@/lib/types';
import { errorText } from '@/messages';
import { Head } from '../area/head';
import { useArea } from '../area/area';
import { useLocale, useMessages } from '../i18n';
import { Dialog } from '../dialog';
import { Icon, type IconName } from '../icons';
import { Shell } from '../studio/shell';
import { NOWHERE } from '../studio/preview';
import { Site, contactButtons, offerCards, streamSupport } from '../site';
import { Blocks, WebsiteFrame, homeHero, channelPosition, hrefFor, inEditor } from './view';
import { scrollWebsite } from './header';
import { DestinationPreview } from './destination-preview';
import {
  applyPreset,
  fromProfile,
  homeAnchorLabels,
  newBlock,
  resetWebsite,
  reviewSections,
  uid,
  presets,
  withEditableAreas,
} from './presets';
import { editorLabels } from './social-editor-text';
import { findSocial, moveEditorBlock, removeEditorBlock, removeSocial } from './social-editor-model';
import { SocialTemplate } from './social-editor-template';
import { Choice, Tool, DestinationDialog, Library, type Picker, type Images, type PickImage } from './fields';
import { BlockInspector, StyleInspector } from './inspector';
import { Templates, StructurePanel, LinkPanel, Pages } from './panels';

const path = '/creators/me/website';
const tabs: Record<string, IconName> = {
  Vorlagen: 'art',
  Aufbau: 'page',
  Stil: 'palette',
  Seiten: 'copy',
  Links: 'link',
};
type Step = { key: string; tag?: string; comments?: boolean; search?: string; top: number; slides: number[] };
type Preview = Pick<PublishedWebsite, 'site' | 'targets'> & Pick<PublicPage, 'live'>;
type Modal =
  | { kind: 'target'; done: (d: Destination) => void; group?: string }
  | { kind: 'picture'; done: PickImage; allowSvg?: boolean }
  | { kind: 'publish' | 'revert' | 'versions' | 'discard' | 'social' };

function EditorFrame({
  pageTools,
  beside,
  actions,
  children,
}: {
  pageTools?: React.ReactNode;
  beside: React.ReactNode;
  actions: React.ReactNode;
  children: React.ReactNode;
}) {
  if (!pageTools)
    return (
      <Shell view="website" title="Meine Website" createMenu={null} beside={beside} actions={actions}>
        {children}
      </Shell>
    );
  return (
    <div className="we-owner">
      <Head view="page">
        <div className="we-owner-bar">
          {pageTools}
          {beside}
          {actions}
        </div>
      </Head>
      <main id="inhalt">
        <h1 className="vh">Meine Website</h1>
        {children}
      </main>
    </div>
  );
}

export function WebsiteEditor({
  pageTools,
  publishOnOpen,
  initial,
  original,
  posts,
  episodes,
  football,
}: {
  pageTools?: React.ReactNode;
  publishOnOpen?: boolean;
  episodes?: import('@aera/core/episodes').Summary[];
  football?: import('@aera/core/fm').Book[];
  initial: EditorState;
  original: PublicPage;
  posts: PostView[];
}) {
  const { data, say, refresh } = useArea();
  const messages = useMessages(),
    locale = useLocale();
  const { creator } = data;
  const areas = {
    football: !!football?.length,
    live: !!(original.channels.length || original.live.length),
    wishlist: !!(
      original.wishlist?.enabled &&
      (original.wishlist.items.length || original.wishlist.suggestions)
    ),
  };
  // Nur der explizite Profilimport übernimmt auch das bisherige Layout.
  const [startSite] = useState(() => withEditableAreas(fromProfile(data, initial, 'classic'), areas));
  const profile = () => fromProfile(data, initial);
  const [state, setState] = useState(() => ({
    ...initial,
    draft: initial.draft && withEditableAreas(initial.draft, areas),
    live: initial.live && withEditableAreas(initial.live, areas),
  }));
  // Ein Rücksprung aus der Einrichtung lädt nur die Quellen neu. Der offene Entwurf,
  // seine Versionsnummer und die Rückgängig-Schritte bleiben im Editor erhalten.
  const [catalog, setCatalog] = useState(initial);
  const setupOpened = useRef(false);
  useEffect(() => {
    const returned = () => {
      if (!setupOpened.current) return;
      setupOpened.current = false;
      refresh();
    };
    window.addEventListener('focus', returned);
    return () => window.removeEventListener('focus', returned);
  }, [refresh]);
  const [site, setSite] = useState(state.draft ?? state.live ?? startSite);
  // Die Mediathek enthält ausschliesslich Pixelbilder. Beim erneuten Auswählen zählen die
  // tatsächlichen SVG-Importe aus dieser Sitzung und den gespeicherten Website-Versionen.
  const [svgLogos, setSvgLogos] = useState(() => {
    const known = new Set<string>();
    const remember = (doc: Website | null) => {
      if (doc?.logoIsSvg && doc.logo) known.add(doc.logo);
    };
    [startSite, initial.draft, initial.live].forEach(remember);
    for (const entry of [...initial.templates, ...initial.history]) remember(entry.site);
    return known;
  });
  const [before, undo] = useState<Website[]>([]),
    [after, redo] = useState<Website[]>([]);
  const [tab, setTab] = useState(pageTools ? 'Aufbau' : 'Links');
  const [pageId, setPage] = useState('home'),
    [focus, setFocus] = useState('');
  const [mobile, setMobile] = useState(false),
    [tools, setTools] = useState(false);
  const [classic, compare] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [as, role] = useState('visitor');
  const [trail, setTrail] = useState<Step[]>([]);
  const currentStep = trail.at(-1);
  const hub = currentStep?.key ?? '';
  // Kommentare im Creator-Modus gelten sofort, unabhängig vom gespeicherten Website-Entwurf.
  const commentCount = useCallback(
    (comments: number | undefined) => {
      setState((current) => {
        if (current.targets.find((d) => d.key === hub)?.comments === comments) return current;
        return { ...current, targets: current.targets.map((d) => (d.key === hub ? { ...d, comments } : d)) };
      });
    },
    [hub],
  );
  const [modal, show] = useState<Modal | undefined>(publishOnOpen ? { kind: 'publish' } : undefined);
  const socialStart = useRef<number | null>(null);
  function setupEvent(step: 'open' | 'cancel' | 'apply' | 'within15' | 'later') {
    void api('POST', path + '/social-events', { step }, undefined, true).catch(() => {});
  }
  function openSocial() {
    if (!state.live || !findSocial(state.live)) {
      socialStart.current ??= Date.now();
      setupEvent('open');
    }
    show({ kind: 'social' });
  }
  const [busy, wait] = useState(false),
    [error, fail] = useState('');
  const viewport = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const current = state.draft ?? state.live ?? startSite;
  const dirty = JSON.stringify(current) !== JSON.stringify(site);
  if (catalog !== initial) {
    setCatalog(initial);
    // Ein im Assistenten bestätigter Entwurf wird sofort sichtbar. Nie lokale Arbeit überschreiben.
    if (initial.revision > state.revision && !dirty && !busy && !modal) {
      const fresh = {
        ...initial,
        draft: initial.draft && withEditableAreas(initial.draft, areas),
        live: initial.live && withEditableAreas(initial.live, areas),
      };
      setState(fresh);
      setSite(fresh.draft ?? fresh.live ?? startSite);
      undo([]);
      redo([]);
      compare(false);
      setPreview(undefined);
      setTrail([]);
      setFocus('');
      setPage('home');
    } else setState({ ...state, targets: initial.targets, images: initial.images });
  }
  const saved = state.draft ? 'Entwurf gesichert' : state.live ? 'Veröffentlicht' : 'Klassische Seite aktiv';
  const page = site.pages.find((p) => p.id === pageId) ?? site.pages[0]!;
  const block = page.blocks.find((b) => b.id === focus);
  const display = preview ?? { site, targets: state.targets };
  // Die eingebetteten Ovateo-Karten verwenden dieselben Farben wie auf der veröffentlichten Seite.
  const previewPage = websiteTheme({
    ...original,
    live: preview?.live ?? original.live,
    creator: {
      ...original.creator,
      following: !!preview && as !== 'visitor',
      membership_tier_id: preview && as !== 'visitor' && as !== 'follower' ? as : null,
    },
    website: { ...display, aliases: {} },
  });
  const visible = display.site.pages.find((p) => p.id === pageId) ?? display.site.pages[0]!;
  const home = original.url || creator.url;
  const settings = { t: messages, links: NOWHERE, locale, preview: true };
  const member = preview && as !== 'visitor' && as !== 'follower' ? as : null;
  const offers = offerCards(
    member ? { ...original, creator: { ...original.creator, membership_tier_id: member } } : original,
    settings,
  );
  const count = (prefix: string) => state.targets.filter((d) => d.key.startsWith(prefix + ':')).length;
  const counts = {
    posts: count('post'),
    forum: count('board'),
    chat: count('room'),
    shop: count('product'),
    courses: count('course'),
    club: offers.memberships.length + offers.other.length,
    wishlist: original.wishlist?.items.length ?? 0,
    episodes: episodes?.length ?? 0,
    football: football?.length ?? 0,
    live: original.live.length,
    recommendations: original.recommendations.length,
    goal: original.funding_goal ? 1 : 0,
  };
  const managed = managedAreas(display.site);
  const hero = homeHero(display.site);
  const hasExtras = Boolean(
    !hero ||
    (original.wishlist && !managed.includes('wishlist')) ||
    original.recommendations.length ||
    original.funding_goal ||
    (previewPage.live.length && !managed.includes('live')) ||
    episodes?.length ||
    (football?.length && !managed.includes('football')) ||
    original.sponsoring,
  );
  const issue = modal?.kind === 'publish' ? publicationIssue(site, state.targets) : null;
  const t = editorLabels(locale);
  const social = findSocial(site);
  const name = (doc: Website | null) => {
    if (!doc) return 'Klassische Seite';
    const active = findSocial(doc);
    if (active?.block.visible)
      return t('profile') + ' · ' + t(active.profile.variant) + ' · ' + active.page.name;
    return doc.type === 'empty' ? 'Eigene Seite' : presets[doc.type].name;
  };

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    const leaving = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest('a') : null;
      if (
        !a ||
        a.target ||
        e.metaKey ||
        e.ctrlKey ||
        a.closest('.ov-page') ||
        a.getAttribute('href')?.startsWith('#')
      )
        return;
      if (!window.confirm('Ungesicherte Änderungen verwerfen und den Editor verlassen?')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', leaving, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', leaving, true);
    };
  }, [dirty]);
  function edit(next: Website) {
    if (busy) return;
    undo([...before.slice(-69), site]);
    redo([]);
    setSite(next);
    fail('');
    compare(false);
    setTrail([]);
  }
  const update = (v: Partial<Website>) => {
    const next = { ...site, ...v };
    if (v.pages && managed.length) next.managedAreas = managed;
    edit(next);
    if (Object.keys(v).some((key) => key.startsWith('header') || key.startsWith('menu') || key === 'sticky'))
      viewport.current?.scrollTo(0, 0);
    if (!v.pages && (v.foot || Object.keys(v).some((key) => key.startsWith('footer')))) {
      requestAnimationFrame(() => {
        const view = viewport.current;
        if (view?.querySelector('.ow-foot')) view.scrollTop = view.scrollHeight;
      });
    }
    const changed =
      (v.hubs && layoutSections.find((key) => v.hubs?.[key] !== site.hubs?.[key])) ||
      (v.extraStyles && extraSections.find((key) => v.extraStyles?.[key] !== site.extraStyles?.[key]));
    if (changed) {
      if (state.targets.some((d) => d.key === 'hub:' + changed)) {
        setTrail([step('hub:' + changed)]);
        viewport.current?.scrollTo(0, 0);
      } else if (counts[changed]) {
        setPage('home');
        requestAnimationFrame(() => {
          const view = viewport.current;
          const area = view?.querySelector('[data-area="' + changed + '"]');
          if (view && area)
            view.scrollTop += area.getBoundingClientRect().top - view.getBoundingClientRect().top - 65;
        });
      }
    }
    if (
      v.article &&
      (v.article.list !== site.article?.list ||
        v.article.gift !== site.article?.gift ||
        v.article.cols !== site.article?.cols ||
        v.article.sliderNav !== site.article?.sliderNav ||
        v.article.sliderRadius !== site.article?.sliderRadius ||
        v.article.sliderSize !== site.article?.sliderSize ||
        v.article.autoplaySeconds !== site.article?.autoplaySeconds) &&
      state.targets.some((d) => d.key === 'hub:posts')
    ) {
      if (hub === 'hub:posts') setTrail(trail);
      else {
        setTrail([step('hub:posts')]);
        viewport.current?.scrollTo(0, 0);
      }
    }
  };
  const change = (v: Partial<WebPage>) =>
    update({ pages: site.pages.map((p) => (p.id === page.id ? { ...p, ...v } : p)) });
  const blocks = (list: Block[]) => change({ blocks: list });
  const select = (id: string) => {
    setPage(id);
    setFocus('');
    setTrail([]);
    compare(false);
    viewport.current?.scrollTo(0, 0);
  };
  function switchTab(t: string, id = '') {
    setTab(t);
    setFocus(id);
    setTools(true);
    compare(false);
    setTrail([]);
    panel.current?.scrollTo(0, 0);
  }
  function scrollToBlock(id: string, navigate = false) {
    requestAnimationFrame(() => {
      const view = viewport.current;
      const section = view?.querySelector<HTMLElement>('[data-block="' + id + '"]');
      if (!view || !section || !view.clientHeight) return;
      if (navigate) section.focus({ preventScroll: true });
      scrollWebsite(section, view, navigate);
    });
  }
  function inspect(id: string, openPanel?: string) {
    switchTab('Aufbau', id);
    scrollToBlock(id);
    if (openPanel)
      requestAnimationFrame(() => {
        const group = panel.current?.querySelector<HTMLDetailsElement>(
          `details[data-panel="${CSS.escape(openPanel)}"]`,
        );
        if (!group) return;
        group.open = true;
        group.scrollIntoView({ block: 'nearest' });
        group.querySelector('summary')?.focus();
      });
  }
  function add(b: Block) {
    if (page.blocks.length >= 64) {
      fail('Diese Seite hat bereits 64 Abschnitte.');
      return;
    }
    blocks([...page.blocks, b]);
    inspect(b.id);
  }
  const remove = () => {
    if (!block) return;
    update(removeEditorBlock(site, page, block));
    switchTab('Aufbau');
  };
  const load = (doc: Website) => {
    edit(withEditableAreas(doc, areas));
    select('home');
    show(undefined);
    setTools(false);
  };
  function step(key: string): Step {
    const view = viewport.current;
    return {
      key,
      top: view?.scrollTop ?? 0,
      slides: Array.from(view?.querySelectorAll('.ow-grid.slider') ?? [], (el) => el.scrollLeft),
    };
  }
  function navigate(key: string, tag?: string, comments?: boolean) {
    const [kind, id, section] = key.split(':');
    if (kind !== 'page' && kind !== 'anchor') {
      if (!inEditor(key) || !display.targets.some((d) => d.key === key)) return;
      if (key === 'hub:message' || key === 'hub:links') {
        const target = state.targets.find((d) => d.key === key);
        if (target) window.open(hrefFor(target, home), '_blank', 'noopener,noreferrer');
        return;
      }
      if (key !== hub) {
        const entry = step(key);
        setTrail(
          kind === 'hub' && !tag
            ? [{ ...(trail[0] ?? entry), key, tag: undefined, search: undefined, comments: undefined }]
            : [...trail, { ...entry, tag, comments }],
        );
      }
      compare(false);
      setTools(false);
      viewport.current?.scrollTo(0, 0);
      return;
    }
    const samePage = id === visible.id && !hub;
    if (id && !samePage) select(id);
    if (section) scrollToBlock(section, true);
    else if (samePage && viewport.current) {
      viewport.current.querySelector<HTMLElement>('.ow-body')?.focus({ preventScroll: true });
      scrollWebsite(null, viewport.current);
    }
    setTools(false);
  }
  function goBack() {
    const from = trail.at(-1);
    if (!from) return;
    setTrail(trail.slice(0, -1));
    requestAnimationFrame(() => {
      const view = viewport.current;
      if (!view) return;
      view.scrollTop = from.top;
      view.querySelectorAll('.ow-grid.slider').forEach((el, i) => {
        el.scrollTo({ left: from.slides[i] ?? 0, behavior: 'instant' });
      });
      const links = view.querySelectorAll<HTMLAnchorElement>('a[data-preview-key]');
      const matches = Array.from(links).filter(
        (link) => link.dataset.previewKey === from.key && link.getClientRects().length,
      );
      const match = (from.comments && matches.find((link) => link.hash === '#kommentare')) || matches[0];
      match?.focus({ preventScroll: true });
    });
  }
  const viewDestination = (d: Destination) => {
    if (d.key.startsWith('tier:') && state.live)
      return '/seite/ansicht?seite=mitgliedschaft' + d.path.slice(d.path.indexOf('#'));
    const route = d.path.split('/');
    if (
      ['beitrag', 'produkt', 'kurs'].includes(route[1] ?? '') &&
      (preview || creator.status !== 'published')
    )
      return (
        '/seite/ansicht?' + new URLSearchParams({ [route[1]!]: route[2]!, als: preview ? as : 'visitor' })
      );
    return hrefFor(d, home);
  };
  const picker: Picker = {
    viewDestination,
    targets: [...state.targets, ...localTargets(site)],
    home,
    navigate,
    pick: (done, group) => show({ kind: 'target', done, group }),
  };
  const images: Images = {
    ids: state.images,
    choose: (done, allowSvg) => show({ kind: 'picture', done, allowSvg }),
  };
  function close() {
    if (!busy) {
      show(undefined);
      fail('');
    }
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    wait(true);
    fail('');
    try {
      await action();
      show(undefined);
    } catch (err) {
      const apiError = err instanceof ApiError ? err : null;
      fail(
        apiError?.code === 'page_changed'
          ? 'In einem anderen Fenster wurde etwas geändert. Lade den aktuellen Stand neu, bevor du weitermachst.'
          : apiError?.code === 'publish_incomplete'
            ? 'Schliesse zuerst die offenen Punkte auf der Studio-Startseite ab.'
            : apiError?.fields.slug
              ? 'Diese Adresse leitet auf eine andere Unterseite weiter.'
              : apiError?.fields.name
                ? 'Bitte wähle einen anderen Vorlagennamen.'
                : apiError?.fields.img
                  ? 'Ein Bild ist nicht mehr verfügbar. Bitte wähle es erneut.'
                  : apiError?.status === 422
                    ? 'Prüfe die Felder, Linkziele und Bilder.'
                    : errorText(messages, apiError?.code ?? 'internal_error'),
      );
    } finally {
      wait(false);
    }
  }
  function valid() {
    const result = website.safeParse(site);
    if (!result.success) {
      const field = result.error.issues[0]?.path.join(' · ');
      fail('Bitte prüfe die Eingaben und die Grösse der Website.' + (field ? ' (' + field + ')' : ''));
      return false;
    }
    return true;
  }
  function patch(action: 'save' | 'discard' | 'template' | 'remove', extra = {}, afterSave?: () => void) {
    if ((action === 'save' || action === 'template') && !valid()) return;
    void run(async () => {
      const response = await api<Pick<EditorState, 'revision' | 'templates'>>('PATCH', path, {
        revision: state.revision,
        action,
        ...extra,
        ...((action === 'save' || action === 'template') && { site }),
      });
      setState({
        ...state,
        ...response,
        ...(action === 'save' ? { draft: site } : action === 'discard' ? { draft: null } : {}),
      });
      if (action === 'discard') {
        setSite(state.live ?? startSite);
        if (pageTools && !state.live) refresh();
        select('home');
        undo([]);
        redo([]);
      }
      afterSave?.();
      say(
        action === 'save'
          ? 'Entwurf gesichert'
          : action === 'discard'
            ? 'Entwurf verworfen'
            : action === 'template'
              ? 'Vorlage gesichert'
              : 'Vorlage entfernt',
      );
    });
  }
  function publish(doc: Website | null) {
    if (doc && !valid()) return;
    void run(async () => {
      const response = await api<Pick<EditorState, 'revision' | 'history' | 'basis'>>(
        'POST',
        path + '/publish',
        { site: doc, revision: state.revision, basis: state.basis },
      );
      if (doc && findSocial(doc)?.block.visible && socialStart.current !== null) {
        setupEvent(Date.now() - socialStart.current <= 15 * 60_000 ? 'within15' : 'later');
        socialStart.current = null;
      }
      setState({ ...state, ...response, live: doc, draft: doc ? null : state.draft });
      setSite(doc ?? state.draft ?? startSite);
      undo([]);
      redo([]);
      select('home');
      setPreview(undefined);
      refresh();
      say(doc ? 'Website veröffentlicht' : 'Klassische Seite wieder aktiv');
    });
  }
  function previewAs(value: string) {
    if (!valid()) return;
    void run(async () => {
      const tier = value !== 'visitor' && value !== 'follower';
      const view = await api<Preview>('POST', path + '/preview', {
        site,
        preview_as: tier ? 'tier' : value,
        ...(tier && { tier_id: value }),
      });
      setPreview(view);
      role(value);
      setTools(false);
      compare(false);
      setTrail((currentTrail) => currentTrail.filter((step) => view.targets.some((d) => d.key === step.key)));
    });
  }
  const editMode = () => {
    setPreview(undefined);
    compare(false);
    setTrail([]);
  };
  const desktop = !!preview || classic;
  const showTools = !desktop && (!pageTools || tools);
  const hubTarget = display.targets.find((d) => d.key === hub);
  const previous = display.targets.find((d) => d.key === trail.at(-2)?.key);
  const previewRole = preview
    ? as
    : hub.startsWith('post:') && creator.status !== 'published'
      ? 'visitor'
      : undefined;
  const structure = { page, site, select, change, update, picker };
  const issueText = error && (
    <div className="we-error" role="alert">
      {error}
      <Tool icon="close" title="Schliessen" run={() => fail('')} />
    </div>
  );
  return (
    <EditorFrame
      pageTools={pageTools}
      beside={<span className="we-status">{busy ? 'Wird geladen …' : dirty ? 'Ungesichert' : saved}</span>}
      actions={
        <div className="we-actions">
          <div className="we-history">
            <Tool
              icon="undo"
              title="Rückgängig"
              disabled={!before.length || busy || desktop}
              run={() => {
                redo([site, ...after]);
                setSite(before.at(-1)!);
                undo(before.slice(0, -1));
                setFocus('');
                setTrail([]);
              }}
            />
            <Tool
              icon="redo"
              title="Wiederholen"
              disabled={!after.length || busy || desktop}
              run={() => {
                undo([...before, site]);
                setSite(after[0]!);
                redo(after.slice(1));
                setFocus('');
                setTrail([]);
              }}
            />
            <Tool
              icon="clock"
              title="Versionen und klassische Seite"
              disabled={busy || desktop}
              run={() => show({ kind: 'versions' })}
            />
          </div>
          <div className="we-publish">
            <button
              className="btn small"
              disabled={busy}
              onClick={() => (desktop ? editMode() : previewAs('visitor'))}
            >
              <Icon name={desktop ? 'edit' : 'eye'} size={16} />
              {desktop ? 'Bearbeiten' : 'Vorschau'}
            </button>
            <button
              className="btn small"
              disabled={busy || (!dirty && !!(state.live || state.draft))}
              onClick={() => patch('save')}
            >
              Entwurf sichern
            </button>
            <button
              className="btn small primary"
              disabled={busy || classic}
              onClick={() => show({ kind: 'publish' })}
            >
              Veröffentlichen
            </button>
          </div>
        </div>
      }
    >
      {!modal && issueText}
      <div
        data-website-unsaved={dirty || busy || !!modal ? '' : undefined}
        className={'we-workspace' + (tools ? ' tools-open' : '') + (!showTools ? ' we-wide' : '')}
        onClickCapture={(e) => {
          if ((e.target as Element).closest('a[target="_blank"][href^="/studio/"]'))
            setupOpened.current = true;
        }}
      >
        {showTools && (
          <aside className="we-tools" inert={busy}>
            <div className="we-tabs">
              {Object.entries(tabs).map(([k, icon]) => (
                <button key={k} aria-pressed={k === tab} onClick={() => switchTab(k)}>
                  <Icon name={icon} size={18} />
                  {k}
                </button>
              ))}
            </div>
            <div className="we-scroll" ref={panel}>
              <div className="we-stack">
                {tab === 'Vorlagen' && (
                  <Templates
                    site={site}
                    state={state}
                    load={load}
                    social={openSocial}
                    configure={
                      social &&
                      (() => {
                        select(social.page.id);
                        inspect(social.block.id);
                      })
                    }
                    apply={(key) => {
                      if (key === 'empty') {
                        const anchors = homeAnchorLabels(site);
                        const hint = anchors.length
                          ? '\n' + t('checkLinks') + ' · ' + anchors.join(', ')
                          : '';
                        if (!confirm(t('clearHint') + hint)) return;
                      }
                      const restore = key !== 'empty' && social?.page.id === 'home';
                      if (restore && !confirm(t('classicHint'))) return;
                      load(applyPreset(restore ? removeSocial(site) : site, key, data, state));
                    }}
                    restart={() => {
                      const count =
                        site.pages.length +
                        ' ' +
                        t('pages') +
                        ' · ' +
                        (site.nav.length + site.foot.length) +
                        ' ' +
                        t('links');
                      if (!confirm(count + '\n' + t('restartHint'))) return;
                      const name = t('backup') + ' ' + new Date().toLocaleString(locale);
                      patch('template', { name }, () => load(resetWebsite(site)));
                    }}
                    save={(name) => patch('template', { name })}
                    remove={(id) => {
                      if (confirm('Eigene Vorlage löschen?')) patch('remove', { id });
                    }}
                  />
                )}
                {tab === 'Aufbau' &&
                  (block ? (
                    <>
                      <BlockInspector
                        key={block.id}
                        b={block}
                        style={site.style}
                        contact={
                          block.social || (page.id === 'home' && block.id === hero?.id)
                            ? { messagesEnabled: original.messages_enabled }
                            : undefined
                        }
                        channelPosition={channelPosition(site, page, block)}
                        networks={
                          block.kind === 'hero'
                            ? [
                                ...new Set([
                                  ...original.channels.map((c) => c.platform),
                                  ...original.theme.social_links.map((p) => p.network),
                                ]),
                              ]
                            : undefined
                        }
                        offers={offers}
                        football={football}
                        streams={original.live}
                        wishCount={counts.wishlist}
                        update={(diff) =>
                          blocks(page.blocks.map((b) => (b === block ? { ...b, ...diff } : b)))
                        }
                        picker={picker}
                        images={images}
                        back={() => switchTab('Aufbau')}
                        remove={remove}
                        duplicate={
                          block.social
                            ? undefined
                            : () =>
                                add({
                                  ...block,
                                  id: uid(),
                                  ...(block.kind === 'hero' && { channels: undefined }),
                                })
                        }
                        classic={() => {
                          if (confirm(t('classicHint'))) edit(removeSocial(site));
                        }}
                        socialTemplate={openSocial}
                      />
                      {site.pages.length > 1 && (
                        <Choice
                          label="Auf andere Seite verschieben"
                          value={page.id}
                          options={Object.fromEntries(
                            site.pages
                              .filter((p) => p.id === page.id || p.blocks.length < 64)
                              .map((p) => [p.id, p.name]),
                          )}
                          on={(key) => {
                            const dest = site.pages.find((p) => p.id === key);
                            if (dest) {
                              edit(moveEditorBlock(site, page, block, dest));
                              select(dest.id);
                              inspect(block.id);
                            }
                          }}
                        />
                      )}
                    </>
                  ) : (
                    <StructurePanel
                      {...structure}
                      edit={inspect}
                      add={(k) =>
                        add({
                          ...newBlock(k, data, state.targets),
                          ...(k === 'hero' &&
                            site.type !== 'empty' && { arrange: presets[site.type].arrange }),
                          ...((k === 'wishlist' || k === 'football' || k === 'live') && site.hubs?.[k]),
                        })
                      }
                    />
                  ))}
                {tab === 'Stil' && (
                  <StyleInspector
                    site={site}
                    update={update}
                    images={images}
                    counts={counts}
                    tiers={original.tiers}
                  />
                )}
                {tab === 'Seiten' && <Pages {...structure} />}
                {tab === 'Links' && <LinkPanel {...structure} add={add} show={navigate} />}
              </div>
            </div>
            <button
              className="we-mobile btn small"
              onClick={() => {
                setTools(false);
                // Mobil ist die Vorschau während der Bearbeitung ausgeblendet und erst jetzt messbar.
                if (focus && !currentStep) scrollToBlock(focus);
              }}
            >
              Zur Seite
            </button>
          </aside>
        )}
        <div className="we-stage">
          <div className="we-bar">
            {!desktop && !(pageTools && tools) && (
              <button className="btn small we-mobile" onClick={() => setTools(true)}>
                Werkzeuge
              </button>
            )}
            {!classic && (
              <select
                aria-label="Seite anzeigen"
                disabled={busy}
                value={hub || visible.id}
                onChange={(e) =>
                  e.target.value.startsWith('hub:') ? navigate(e.target.value) : select(e.target.value)
                }
              >
                {hubTarget && !hub.startsWith('hub:') && <option value={hub}>{hubTarget.title}</option>}
                {display.site.pages.map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.name || 'Ohne Namen'}
                  </option>
                ))}
                {display.targets
                  .filter((d) => d.key.startsWith('hub:') && !['hub:links', 'hub:message'].includes(d.key))
                  .map((d) => (
                    <option key={d.key} value={d.key}>
                      {d.title}
                    </option>
                  ))}
              </select>
            )}
            <span className="we-fill we-address">
              {hostOf(home)}
              {classic ? '' : '/' + (hubTarget ? hubTarget.path.slice(1) : visible.slug)}
            </span>
            {preview ? (
              <select
                value={as}
                disabled={busy}
                aria-label="Vorschau als"
                onChange={(e) => previewAs(e.target.value)}
              >
                <option value="visitor">Als Gast</option>
                <option value="follower">Als Follower</option>
                {data.tiers
                  .filter((t) => t.status !== 'archived')
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
            ) : (
              <button
                className="btn small"
                onClick={() => {
                  compare(!classic);
                  setTrail([]);
                }}
              >
                {classic ? 'Zum Entwurf' : 'Vergleichen'}
              </button>
            )}
            <Tool icon="device" title="Desktop" run={() => setMobile(false)} pressed={!mobile} />
            <Tool icon="phone" title="Mobil" run={() => setMobile(true)} pressed={mobile} />
            {creator.status === 'published' && (
              <a
                className="icon-btn"
                title="Öffentliche Seite öffnen"
                href={home}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="external" size={16} />
              </a>
            )}
          </div>
          <div className="we-canvas">
            <div
              className={'we-viewport' + (mobile ? ' we-phone' : '')}
              style={classic ? undefined : pageLook(previewPage.theme).style}
              ref={viewport}
              aria-busy={busy}
              inert={busy}
            >
              {classic ? (
                <div inert>
                  <Site {...settings} page={original} posts={posts} collections={[]} />
                </div>
              ) : (
                <WebsiteFrame {...display} home={home} navigate={navigate} resolve={viewDestination}>
                  {hubTarget && (
                    <button className="we-back" type="button" onClick={goBack}>
                      <Icon name="back" size={16} /> Zurück zu „{previous?.title ?? visible.name}“
                    </button>
                  )}
                  {hubTarget && currentStep ? (
                    <DestinationPreview
                      key={hub + ':' + previewRole}
                      target={hubTarget}
                      tag={currentStep.tag}
                      comments={currentStep.comments}
                      onCommentCount={previewRole ? undefined : commentCount}
                      search={currentStep.search}
                      onSearch={(search) => setTrail([...trail.slice(0, -1), { ...currentStep, search }])}
                      original={original}
                      display={display}
                      role={previewRole}
                      navigate={navigate}
                      resolve={viewDestination}
                      offers={offers}
                    />
                  ) : (
                    <div className="ow-blocks">
                      <Blocks
                        {...display}
                        page={visible}
                        home={home}
                        navigate={navigate}
                        resolve={viewDestination}
                        edit={preview ? undefined : inspect}
                        selected={preview ? undefined : focus}
                        offers={offers}
                        contact={contactButtons(previewPage, settings)}
                        source={previewPage}
                        support={streamSupport(previewPage, settings)}
                        football={football}
                        preview
                      />
                      {visible.id === 'home' && hasExtras && (
                        <div
                          className="we-extras"
                          onClick={(event) => {
                            if ((event.target as Element).closest('a')) event.preventDefault();
                          }}
                        >
                          <Site
                            {...settings}
                            links={{ ...NOWHERE, home, website: viewDestination }}
                            page={previewPage}
                            posts={posts}
                            collections={[]}
                            episodes={episodes}
                            football={football}
                            extrasOnly
                          />
                        </div>
                      )}
                      {!visible.blocks.some((b) => b.visible) && !preview && (
                        <button className="btn we-empty" onClick={() => switchTab('Aufbau')}>
                          + Ersten Abschnitt hinzufügen
                        </button>
                      )}
                    </div>
                  )}
                </WebsiteFrame>
              )}
            </div>
          </div>
          <div className="we-hint" role="status">
            {preview && visible.id !== pageId && site.pages.some((p) => p.id === pageId)
              ? t('hiddenPage')
              : classic
                ? 'Bisherige klassische Seite · Ansicht als Gast'
                : preview
                  ? 'Vorschau · Hier kannst du Inhalte ansehen. Käufe und Nachrichten sind deaktiviert.'
                  : state.live
                    ? 'Individuelle Website aktiv. Änderungen erscheinen erst nach der Veröffentlichung.'
                    : 'Deine klassische Seite bleibt bis zur Veröffentlichung unverändert.'}
          </div>
        </div>
      </div>
      {modal?.kind === 'social' && (
        <SocialTemplate
          site={site}
          state={state}
          data={data}
          close={() => {
            if (socialStart.current !== null) {
              setupEvent('cancel');
              socialStart.current = null;
            }
            close();
          }}
          apply={({ site, page, block }) => {
            if (socialStart.current !== null) setupEvent('apply');
            edit(site);
            close();
            select(page.id);
            inspect(block.id);
          }}
          preview={({ site, page }) => {
            const sample = { site, targets: state.targets };
            const source = websiteTheme({ ...original, website: { ...sample, aliases: {} } });
            return (
              <div style={pageLook(source.theme).style}>
                <WebsiteFrame {...sample} home={home}>
                  <div className="ow-blocks">
                    <Blocks
                      {...sample}
                      page={page}
                      source={source}
                      home={home}
                      preview
                      offers={offers}
                      contact={contactButtons(source, settings)}
                      football={football}
                    />
                  </div>
                </WebsiteFrame>
              </div>
            );
          }}
        />
      )}
      {modal?.kind === 'target' && (
        <DestinationDialog
          picker={picker}
          group={modal.group}
          on={(d) => {
            modal.done(d);
            show(undefined);
          }}
          close={close}
        />
      )}
      {modal?.kind === 'picture' && (
        <Library
          allowSvg={modal.allowSvg}
          images={state.images}
          on={(id, svg) => {
            if (svg) setSvgLogos(new Set(svgLogos).add(id));
            modal.done(id, svg || svgLogos.has(id));
            setState({ ...state, images: [...new Set([id, ...state.images])] });
            close();
          }}
          close={close}
        />
      )}
      {modal?.kind === 'versions' && (
        <Dialog title="Versionen & klassische Seite" onClose={close}>
          <p>Öffentlich aktiv · {name(state.live)}</p>
          {state.live && (
            <button className="btn" onClick={() => show({ kind: 'revert' })}>
              Zur klassischen Seite wechseln
            </button>
          )}
          <button className="btn" onClick={() => load(profile())}>
            Klassische Seite als Entwurf übernehmen
          </button>
          {(state.draft || dirty) && (
            <button className="btn" onClick={() => show({ kind: 'discard' })}>
              Entwurf verwerfen
            </button>
          )}
          {state.history.length > 0 && (
            <>
              <h3>Frühere Versionen</h3>
              <p>Eine Version wird zuerst als Entwurf geöffnet.</p>
            </>
          )}
          {state.history.map((v, i) => (
            <button key={i} className="we-pick" onClick={() => load(v.site ?? profile())}>
              {name(v.site)} · {new Date(v.date).toLocaleString('de-CH')}
            </button>
          ))}
          <button className="btn" onClick={close}>
            Schliessen
          </button>
        </Dialog>
      )}
      {modal && ['publish', 'revert', 'discard'].includes(modal.kind) && (
        <Dialog
          title={
            modal.kind === 'revert'
              ? 'Klassische Seite wieder anzeigen?'
              : modal.kind === 'discard'
                ? 'Entwurf verwerfen?'
                : 'Website veröffentlichen?'
          }
          onClose={close}
        >
          <p>
            {modal.kind === 'revert'
              ? 'Dein klassischer Aufbau wird sofort wieder sichtbar. Die individuelle Website bleibt im Versionsverlauf. Gesicherte Entwürfe bleiben erhalten. Ungesicherte Änderungen gehen verloren.'
              : modal.kind === 'discard'
                ? 'Der gespeicherte Entwurf und lokale Änderungen werden entfernt. Deine öffentliche Seite bleibt gleich.'
                : 'Die neue Website wird auf ' +
                  hostOf(home) +
                  ' sichtbar. Dein bisheriger Aufbau bleibt erhalten. Du kannst unter „Versionen“ zurückwechseln.'}
          </p>
          {issue && <p role="alert">{issue}</p>}
          {modal.kind === 'publish' &&
            reviewSections(site).map(({ page, block, panel }) => (
              <button
                className="we-pick"
                key={page.id + ':' + block.id + ':' + panel}
                onClick={() => {
                  close();
                  editMode();
                  select(page.id);
                  inspect(
                    block.id,
                    panel === 'images'
                      ? t('images')
                      : panel === 'gallery'
                        ? 'Galeriebilder'
                        : block.kind === 'quote'
                          ? 'Quelle gestalten'
                          : 'Titel gestalten',
                  );
                }}
              >
                <Icon name="edit" size={16} />
                {panel === 'title' ? t('review') : t('descriptions')} · {page.name} ·{' '}
                {block.title || block.kind}
              </button>
            ))}
          {issueText}
          <div className="we-row">
            <button className="btn" disabled={busy} onClick={close}>
              Abbrechen
            </button>
            <button
              className="btn primary"
              disabled={!!issue || busy}
              onClick={() =>
                modal.kind === 'discard' ? patch('discard') : publish(modal.kind === 'publish' ? site : null)
              }
            >
              {modal.kind === 'revert'
                ? 'Zurückwechseln'
                : modal.kind === 'discard'
                  ? 'Verwerfen'
                  : 'Jetzt veröffentlichen'}
            </button>
          </div>
        </Dialog>
      )}
    </EditorFrame>
  );
}
