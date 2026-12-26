'use client';
import { IMAGE_TYPES, NAME_MAX } from '@aera/core/onboarding';
import { BIO_MAX, HOME_SECTIONS, SECTION_TITLE_MAX, type SectionKind } from '@aera/core/page';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { api, ApiError } from '@/lib/api';
import { pageLook } from '@/lib/color';
import { imagePath } from '@/lib/images';
import { WishManager } from '../wishlist/manager';
import type { ManagedWishlist, Section, SitePage } from '@/lib/types';
import { PlatformBadge } from '../brand';
import { CoverImage } from '../cover-image';
import { initials } from '../creator-page';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { PageName } from '../page-logo';
import { sectionId, type SiteSection } from '../page-parts';
import { PageMenuBar } from './page-menu-editor';
import { useAutosave } from '../use-autosave';
import { useUpload } from '../use-upload';
import { useArea } from './area';
import { ImageEditor, type ImageDraft } from './image-editor';
import { Editable } from './editable';
import { Head, Status } from './head';
import { Progress } from './progress';
import { SectionBody } from './sections';
import { Sheet } from './sheet';

/** Die eigene Seite im Bearbeitungsmodus. Texte und Reihenfolge speichern sich selbst (MB-1, MB-2, MB-7). */
export function PageEditor({
  wishlist,
  visible,
}: {
  wishlist?: ManagedWishlist | null;
  visible: SiteSection[];
}) {
  const [list, setList] = useState(wishlist);
  const messages = useMessages();
  const t = messages.area;
  const { data, say, refresh } = useArea();
  const { creator } = data;
  const [name, setName] = useState(creator.name);
  const [bio, setBio] = useState(creator.bio ?? '');
  const [sections, setSections] = useState(data.page.sections);
  const [adding, setAdding] = useState(false);
  const [dragged, setDragged] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  const profile = useAutosave<{ name?: string; bio: string }>((body) => api('PATCH', '/creators/me', body));
  /** Für «Rückgängig», das erst später und mit dem dann gültigen Stand läuft. */
  const latest = useRef(sections);
  /** Stand, auf dem die nächste Änderung beruht. */
  const version = useRef(data.page.updated_at);
  const writeSections = async (list: Section[]) => {
    const saved = await api<SitePage>('PATCH', '/pages/home', {
      updated_at: version.current,
      sections: list.map(({ id, kind, is_visible, content }) => ({ id, kind, is_visible, content })),
    });
    version.current = saved.updated_at;
  };
  const page = useAutosave<Section[]>(async (list) => {
    try {
      await writeSections(list);
    } catch (err) {
      if (!(err instanceof ApiError && err.code === 'page_changed')) throw err;
      version.current = '';
      say(t.pageChanged);
      refresh();
    }
  });
  useEffect(() => {
    if (page.status !== 'saved' || data.page.updated_at <= version.current) return;
    version.current = data.page.updated_at;
    latest.current = data.page.sections;
    // Der Server hat einen neueren Stand, etwa weil ein Angebot seinen Abschnitt mitbringt.
    setSections(data.page.sections);
  }, [data.page, page.status]);

  const status = [profile.status, page.status];
  const saving = status.includes('error') ? 'error' : status.includes('saving') ? 'saving' : 'saved';
  const settle = () => {
    void profile.settle().catch(() => {});
    void page.settle().catch(() => {});
  };
  const change = (next: Section[]) => {
    latest.current = next;
    setSections(next);
    page.later(next);
  };
  const changeProfile = (next: { name: string; bio: string }) => {
    setName(next.name);
    setBio(next.bio);
    // Ein leerer Name wird nicht gespeichert; beim Verlassen kommt der bisherige zurück.
    profile.later({ ...(next.name.trim() && { name: next.name }), bio: next.bio });
  };
  const titleOf = (section: Section) => section.content.title || t.sections[section.kind];

  function move(from: number, to: number) {
    if (to < 1 || to >= sections.length || from === to) return;
    const next = [...sections];
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  }
  function remove(index: number) {
    const gone = sections[index]!;
    change(sections.filter((s) => s !== gone));
    say(t.removed(titleOf(gone)), () => {
      const now = latest.current;
      if (!now.some((s) => s.kind === gone.kind)) change([...now.slice(0, index), gone, ...now.slice(index)]);
    });
    document.getElementById('add-section')?.focus();
  }
  const look = pageLook(data.theme);
  const missing = HOME_SECTIONS.filter((kind) => !sections.some((s) => s.kind === kind));
  const banner = data.theme.layout === 'banner';
  const navigation = (
    <PageMenuBar
      sections={sections}
      banner={banner}
      visible={visible}
      wishlist={!!list?.enabled}
      save={async (menu, hidden) => {
        // Auch die letzte noch offene Texteingabe gehört zur selben Seitenversion.
        await page.settle();
        const next = latest.current.map((section) =>
          section.kind === 'header'
            ? { ...section, content: { ...section.content, menu, menu_hidden: hidden || undefined } }
            : section,
        );
        await writeSections(next);
        latest.current = next;
        setSections(next);
        say(t.saved);
      }}
    />
  );

  return (
    <>
      <Head view="page">
        <Status saving={saving} />
      </Head>
      <main id="inhalt" className={`${look.className} editing`} style={look.style}>
        <h1 className="vh">{t.title}</h1>
        <div className="cp">
          <Hero>
            <PageName theme={data.theme}>
              <Editable
                className="cp-name"
                value={name}
                label={t.name}
                max={NAME_MAX}
                onChange={(value) => changeProfile({ name: value, bio })}
                onDone={() => {
                  if (!name.trim()) setName(creator.name);
                  settle();
                }}
              />
            </PageName>
            <Editable
              className="cp-bio"
              value={bio}
              label={t.bio}
              placeholder={t.bioHint}
              max={BIO_MAX}
              onChange={(value) => changeProfile({ name, bio: value })}
              onDone={settle}
            />
          </Hero>
          {banner && navigation}
          <div className="cp-main">
            {!banner && navigation}
            <Progress lead={t.checklist.lead} />
            {list && (
              <section id={sectionId('wishlist')}>
                <WishManager compact first={list} changed={setList} />
              </section>
            )}
            {sections.map((section, i) => {
              if (section.kind === 'header') return null;
              const title = titleOf(section);
              return (
                <section
                  key={section.kind}
                  id={sectionId(section.kind)}
                  data-section={section.kind}
                  className={over === i && dragged !== i ? 'over' : ''}
                  onDragOver={(event) => {
                    if (dragged === null) return;
                    event.preventDefault();
                    setOver(i);
                  }}
                  onDrop={(event) => {
                    if (dragged === null) return;
                    // Beim Ablegen auf einem Titelfeld darf der Browser keinen Text einfügen.
                    event.preventDefault();
                    move(dragged, i);
                  }}
                >
                  <div className="section-head">
                    <h2 className="vh">{title}</h2>
                    <Editable
                      className="section-title"
                      value={section.content.title ?? t.sections[section.kind]}
                      label={`${t.sectionTitle}: ${t.sections[section.kind]}`}
                      placeholder={t.sections[section.kind]}
                      max={SECTION_TITLE_MAX}
                      onChange={(value) =>
                        change(
                          sections.map((s) =>
                            s === section ? { ...s, content: { ...s.content, title: value } } : s,
                          ),
                        )
                      }
                      onDone={settle}
                    />
                    <span
                      className="icon-btn grip"
                      draggable
                      aria-hidden="true"
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('application/x-ovateo-section', section.kind);
                        setDragged(i);
                      }}
                      onDragEnd={() => {
                        setDragged(null);
                        setOver(null);
                      }}
                    >
                      <Icon name="grip" size={18} />
                    </span>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t.up(title)}
                      aria-disabled={i === 1}
                      onClick={() => move(i, i - 1)}
                    >
                      <Icon name="up" size={18} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t.down(title)}
                      aria-disabled={i === sections.length - 1}
                      onClick={() => move(i, i + 1)}
                    >
                      <Icon name="down" size={18} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t.remove(title)}
                      onClick={() => remove(i)}
                    >
                      <Icon name="trash" size={18} />
                    </button>
                  </div>
                  {section.kind === 'shop' && (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={section.is_visible}
                        onChange={({ target }) =>
                          change(
                            sections.map((s) => (s === section ? { ...s, is_visible: target.checked } : s)),
                          )
                        }
                      />
                      {t.showShop}
                    </label>
                  )}
                  <SectionBody
                    section={section}
                    onChange={(content) =>
                      change(
                        sections.map((s) =>
                          s === section ? { ...s, content: { ...s.content, ...content } } : s,
                        ),
                      )
                    }
                    onDone={settle}
                  />
                </section>
              );
            })}
            <button type="button" id="add-section" className="add-section" onClick={() => setAdding(true)}>
              <Icon name="plus" size={18} />
              {t.addSection}
            </button>
            {!(data.creator.plan_access.hide_badge && data.theme.hide_platform_badge) && (
              <p className="cp-foot">
                <PlatformBadge label={messages.page.badge} />
              </p>
            )}
          </div>
        </div>
        {adding && (
          <Sheet title={t.addSection} onClose={() => setAdding(false)}>
            {missing.map((kind) => (
              <button
                key={kind}
                type="button"
                className="tile"
                onClick={() => {
                  change([...sections, { kind, is_visible: true, content: {} }]);
                  void page.settle().catch(() => {});
                  setAdding(false);
                }}
              >
                <Icon name={SECTION_ICONS[kind]} />
                <span>
                  <strong>{t.sections[kind]}</strong>
                  <small>{t.sectionHints[kind]}</small>
                </span>
              </button>
            ))}
            {!missing.length && <p>{t.allSections}</p>}
          </Sheet>
        )}
      </main>
    </>
  );
}

const SECTION_ICONS = {
  header: 'art',
  about: 'person',
  offers: 'memberships',
  shop: 'shop',
  courses: 'education',
  posts: 'posts',
  events: 'calendar',
  faq: 'community',
} as const satisfies Record<SectionKind, string>;

/** Titelbild, Profilbild und Farbe mit ihren Schaltflächen direkt auf dem Bild. */
function Hero({ children }: { children: React.ReactNode }) {
  const t = useMessages().area;
  const { data, open } = useArea();
  const { cover, avatar, name } = data.creator;
  const frame = useRef<HTMLSpanElement>(null);
  const coverPicker = useImage('cover', frame);
  const avatarPicker = useImage('avatar');
  const error = coverPicker.error || avatarPicker.error;
  return (
    <div className={cover ? 'cp-hero' : 'cp-hero plain'}>
      <span className="cover-frame" ref={frame}>
        {cover && <CoverImage image={cover} />}
      </span>
      <div className="cp-tools">
        {coverPicker.element}
        <button
          type="button"
          className="btn small"
          aria-label={t.color}
          title={t.color}
          onClick={() => open({ kind: 'color' })}
        >
          <Icon name="edit" size={16} />
          <span className="tool-label">{t.color}</span>
        </button>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="cp-intro">
        <div className="face-edit">
          <div className="cp-ava">{avatar ? <img src={imagePath(avatar)} alt="" /> : initials(name)}</div>
          {avatarPicker.element}
        </div>
        {children}
      </div>
    </div>
  );
}

function useImage(kind: 'cover' | 'avatar', frame?: RefObject<HTMLSpanElement | null>) {
  const t = useMessages().area;
  const { data, refresh, act, say } = useArea();
  const input = useRef<HTMLInputElement>(null);
  const picture = useUpload('public_image');
  const [draft, setDraft] = useState<ImageDraft | null>(null);
  const image = data.creator[kind];
  const save = (id: string | null, crop?: ImageDraft['crop']) =>
    api('PATCH', '/creators/me', {
      [`${kind}_media_id`]: id,
      ...(crop && { [`${kind}_crop`]: crop }),
    });
  const label = picture.busy ? t.uploading : image ? t[kind].change : t[kind].add;
  const small = kind === 'avatar';
  return {
    error: picture.error,
    element: (
      <>
        {draft && (
          <ImageEditor
            draft={draft}
            frame={frame}
            onClose={() => setDraft(null)}
            onSave={async (crop) => {
              await save(draft.media_id, crop);
              refresh();
              say(t[kind].saved);
            }}
          />
        )}
        <button
          type="button"
          className={small ? 'round-btn' : 'btn small'}
          aria-label={label}
          title={label}
          aria-disabled={picture.busy}
          onClick={() => !picture.busy && input.current?.click()}
        >
          <Icon name={small ? 'edit' : 'art'} size={16} />
          {!small && <span className="tool-label">{label}</span>}
        </button>
        {image && !picture.busy && (
          <button
            type="button"
            className={small ? 'round-btn second' : 'btn small'}
            title={t[kind].adjust}
            aria-label={t[kind].adjust}
            onClick={() => setDraft(image)}
          >
            <Icon name="crop" size={16} />
            {!small && <span className="adjust-label">{t.cover.adjustShort}</span>}
          </button>
        )}
        {image && !picture.busy && (
          <button
            type="button"
            className={small ? 'round-btn third' : 'btn small'}
            aria-label={t[kind].remove}
            title={t[kind].remove}
            onClick={() =>
              act(
                () => save(null),
                t[kind].removed,
                () => save(image.media_id, image.crop),
              )
            }
          >
            <Icon name="trash" size={16} />
          </button>
        )}
        <input
          ref={input}
          type="file"
          hidden
          accept={IMAGE_TYPES.join(',')}
          data-testid={`${kind}-file`}
          onChange={async ({ target }) => {
            const file = target.files?.[0];
            target.value = '';
            if (!file || !picture.valid(file)) return;
            const media = await picture.upload(file);
            if (media) setDraft({ media_id: media.id });
          }}
        />
      </>
    ),
  };
}
