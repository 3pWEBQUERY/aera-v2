'use client';
import { IMAGE_TYPES, NAME_MAX } from '@aera/core/onboarding';
import { BIO_MAX, HOME_SECTIONS, SECTION_TITLE_MAX, type SectionKind } from '@aera/core/page';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type RefObject } from 'react';
import { api } from '@/lib/api';
import { autosaveApi } from '@/lib/autosave';
import { pageLook } from '@/lib/color';
import { imagePath } from '@/lib/images';
import { WishManager } from '../wishlist/manager';
import type { Creator, ManagedWishlist, Section, SitePage } from '@/lib/types';
import { PlatformBadge } from '../brand';
import { CoverImage } from '../cover-image';
import { initials } from '../creator-page';
import { useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import { PageName } from '../page-logo';
import { sectionId, type SiteSection } from '../page-parts';
import { PageMenuBar } from './page-menu-editor';
import { Tooltip } from '../tooltip';
import { useAreaAutosave } from '../use-autosave';
import { useUpload } from '../use-upload';
import { useArea } from './area';
import { ImageEditor, type ImageDraft } from './image-editor';
import { Editable } from './editable';
import { FAN_PATH, Head, Status } from './head';
import { Progress } from './progress';
import { SectionBody } from './sections';
import { Sheet } from './sheet';

/** Die eigene Seite im Bearbeitungsmodus. Texte und Reihenfolge speichern sich selbst (MB-1, MB-2, MB-7). */
export function PageEditor({
  wishlist,
  hasWebsite,
  visible,
}: {
  hasWebsite?: boolean;
  wishlist?: ManagedWishlist | null;
  visible: SiteSection[];
}) {
  const [list, setList] = useState(wishlist);
  const messages = useMessages();
  const t = messages.area;
  const { data, say } = useArea();
  const { creator } = data;
  const router = useRouter();
  const [opening, startPreview] = useTransition();
  const [name, setName] = useState(creator.name);
  const [bio, setBio] = useState(creator.bio ?? '');
  const [sections, setSections] = useState(data.page.sections);
  const [adding, setAdding] = useState(false);
  const [dragged, setDragged] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  const savedName = useRef(creator.name);
  const profileVersion = ({ name, bio }: Creator) => JSON.stringify([name, bio]);
  const profile = useAreaAutosave<{ name?: string; bio: string }>(data, 'profile', {
    version: profileVersion(creator),
    check: profileVersion,
    send: async ({ name, bio }) => {
      const saved = await autosaveApi<Creator>(
        'PATCH',
        '/creators/me',
        { name, bio },
        { 'x-workspace': creator.id },
      );
      savedName.current = saved.name;
      return profileVersion(saved);
    },
  });
  // Entfernen und Rückgängig laufen ohne Dialog. Die Vorschau muss auch darauf warten.
  const images = useRef(new Set<Promise<void>>());
  const saveImage: SaveImage = async (body) => {
    const request = api('PATCH', '/creators/me', body);
    images.current.add(request);
    try {
      await request;
    } finally {
      images.current.delete(request);
    }
  };
  /** Für «Rückgängig», das erst später und mit dem dann gültigen Stand läuft. */
  const latest = useRef(sections);
  /** Stand, auf dem die nächste Änderung beruht. */
  const version = useRef(data.page.updated_at);
  const writeSections = async (list: Section[], base: string) => {
    const saved = await autosaveApi<SitePage>(
      'PATCH',
      '/pages/home',
      {
        updated_at: base,
        sections: list.map(({ id, kind, is_visible, content }) => ({ id, kind, is_visible, content })),
      },
      { 'x-workspace': creator.id },
    );
    version.current = saved.updated_at;
    return saved.updated_at;
  };
  const page = useAreaAutosave<Section[]>(data, 'sections:' + data.page.id, {
    version: data.page.updated_at,
    send: writeSections,
  });
  useEffect(() => {
    if (page.status !== 'saved' || data.page.updated_at <= version.current) return;
    version.current = data.page.updated_at;
    page.adopt(data.page.updated_at);
    latest.current = data.page.sections;
    // Der Server hat einen neueren Stand, etwa weil ein Angebot seinen Abschnitt mitbringt.
    setSections(data.page.sections);
  }, [data.page, page.status, page.adopt]);

  const status = [profile.status, page.status];
  const saving = status.includes('error') ? 'error' : status.includes('saving') ? 'saving' : 'saved';
  const flush = () => Promise.all([profile.settle(), page.settle(), ...images.current]);
  const settle = () => {
    void flush().catch(() => {});
  };
  const preview = (event: { preventDefault(): void }, target = FAN_PATH) => {
    event.preventDefault();
    if (opening) return;
    startPreview(async () => {
      try {
        await flush();
      } catch {
        say(t.unsaved);
        return;
      }
      router.push(target);
    });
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
        page.adopt(await writeSections(next, version.current));
        latest.current = next;
        setSections(next);
        say(t.saved);
      }}
    />
  );

  return (
    <>
      <Head view="page" onPreview={preview}>
        <Status saving={saving} onPreview={preview} />
        {profile.recovery}
        {page.recovery}
      </Head>
      <main id="inhalt" className={`${look.className} editing`} style={look.style} inert={opening}>
        <h1 className="vh">{t.title}</h1>
        {!data.user.team && (
          <div className="we-classic">
            <span>
              {hasWebsite
                ? 'Hier bearbeitest du dein Profil und die klassische Seite. Dein Website-Layout bleibt erhalten.'
                : 'Eigene Website mit Vorlagen, Unterseiten und Links gestalten'}
            </span>
            <button
              type="button"
              className="btn small"
              onClick={(e) => preview(e, hasWebsite ? '/seite' : '/studio/website')}
            >
              {hasWebsite ? 'Zurück zur Website' : 'Website-Editor öffnen'}
            </button>
          </div>
        )}
        <div className="cp">
          <Hero name={name} saveImage={saveImage}>
            <PageName theme={data.theme}>
              <Editable
                className="cp-name"
                value={name}
                label={t.name}
                max={NAME_MAX}
                onChange={(value) => changeProfile({ name: value, bio })}
                onDone={() => {
                  if (!name.trim()) setName(savedName.current);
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
            <Progress lead={t.checklist.lead} onPreview={preview} />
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

type SaveImage = (body: object) => Promise<void>;

function ImageTool({
  label,
  icon,
  busy,
  onClick,
}: {
  label: string;
  icon: IconName;
  busy?: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip text={label}>
      <button type="button" className="image-tool" aria-label={label} aria-disabled={busy} onClick={onClick}>
        <Icon name={icon} size={18} />
      </button>
    </Tooltip>
  );
}

/** Titelbild, Profilbild und Farbe mit ihren Schaltflächen direkt auf dem Bild. */
function Hero({
  name,
  saveImage,
  children,
}: {
  name: string;
  saveImage: SaveImage;
  children: React.ReactNode;
}) {
  const t = useMessages().area;
  const { data, open } = useArea();
  const { cover, avatar } = data.creator;
  const frame = useRef<HTMLSpanElement>(null);
  const coverPicker = useImage('cover', saveImage, frame);
  const avatarPicker = useImage('avatar', saveImage);
  const error = coverPicker.error || avatarPicker.error;
  return (
    <div className={cover ? 'cp-hero' : 'cp-hero plain'}>
      <span className="cover-frame" ref={frame}>
        {cover && <CoverImage image={cover} />}
      </span>
      <div className="cp-tools">
        {coverPicker.element}
        <ImageTool label={t.color} icon="palette" onClick={() => open({ kind: 'color' })} />
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="cp-intro">
        <div className="face-edit">
          <div className="cp-ava">{avatar ? <img src={imagePath(avatar)} alt="" /> : initials(name)}</div>
          <div className="face-tools">{avatarPicker.element}</div>
        </div>
        {children}
      </div>
    </div>
  );
}

function useImage(kind: 'cover' | 'avatar', saveImage: SaveImage, frame?: RefObject<HTMLSpanElement | null>) {
  const t = useMessages().area;
  const { data, refresh, act, say } = useArea();
  const input = useRef<HTMLInputElement>(null);
  const picture = useUpload('public_image');
  const [draft, setDraft] = useState<ImageDraft | null>(null);
  const image = data.creator[kind];
  const save = (id: string | null, crop?: ImageDraft['crop']) =>
    saveImage({
      [`${kind}_media_id`]: id,
      ...(crop && { [`${kind}_crop`]: crop }),
    });
  const label = picture.busy ? t.uploading : image ? t[kind].change : t[kind].add;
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
        <ImageTool
          icon={kind === 'avatar' ? 'edit' : 'art'}
          label={label}
          busy={picture.busy}
          onClick={() => !picture.busy && input.current?.click()}
        />
        {image && !picture.busy && (
          <>
            <ImageTool icon="crop" label={t[kind].adjust} onClick={() => setDraft(image)} />
            <ImageTool
              icon="trash"
              label={t[kind].remove}
              onClick={() =>
                act(
                  () => save(null),
                  t[kind].removed,
                  () => save(image.media_id, image.crop),
                )
              }
            />
          </>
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
