import {
  blockColors,
  socialCoverHeight,
  extraSections,
  layoutSections,
  managedAreas,
  type LayoutSection,
  type Block,
  type Website,
} from '@aera/core/website';
import { offerItems, type WebsiteOffers } from './content';
import { defaultSliderSize } from './slider';
import { GiftSettings, PostSource, PostAppearance } from './post-settings';
import type { LiveChannel, Tier } from '@/lib/types';
import { PLATFORM_NAMES } from '@aera/core/channels';
import { headerColors } from './header-style';
import { FooterInspector } from './footer-inspector';
import { NETWORKS } from '@aera/core/link-page';
import { contrast, MIN_CONTRAST, textOn } from '@aera/core/theme';
import { useLocale } from '../i18n';
import { editorLabels } from './social-editor-text';
import { SocialSettings } from './social-editor';
import { mediaPath } from '@/lib/images';
import { fonts, kinds, palette, styles } from './presets';
import {
  Choice,
  Field,
  Panel,
  Media,
  Range,
  Target,
  Toggle,
  Tool,
  ListLinks,
  Move,
  type Picker,
  type Images,
} from './fields';
import { entriesFor, feeds, selectableEntries } from '@aera/core/website';
import { useId, useState } from 'react';

const views = { grid: 'Raster (Grid)', slider: 'Slider', list: 'Liste', card: 'Grosse Karten' };
const hubNames: Record<LayoutSection, string> = {
  club: 'Mitgliedschaft & Angebote',
  shop: 'Shop',
  courses: 'Kurse',
  forum: 'Forum',
  chat: 'Chat',
  recommendations: 'Empfehlungen',
  wishlist: 'Wunschliste',
  episodes: 'Serien',
  live: 'Live-Kanäle',
  football: 'Vereinshefte',
};
const arrangements = {
  right: 'Bild rechts',
  left: 'Bild links',
  full: 'Vollbild',
  top: 'Bild oben',
  circle: 'Kreis',
  inset: 'Eingerahmt',
  cinema: 'Kino',
  portrait: 'Porträt',
  record: 'Schallplatte',
  poster: 'Plakat',
  plain: 'Nur Text',
  letter: 'Kolumne',
  profile: 'Profil',
  wall: 'Ausstellung',
  banner: 'Banner',
  split: 'Geteilt',
};
type WithTools = { picker: Picker; images: Images };
type DisplayOptions = Pick<Block, 'cols' | 'autoplaySeconds' | 'sliderNav' | 'sliderRadius' | 'sliderSize'>;
function Columns({
  view,
  cols,
  autoplaySeconds,
  sliderNav,
  sliderRadius,
  sliderSize,
  style,
  total,
  on,
}: DisplayOptions & {
  view: Block['view'];
  style: Website['style'];
  total?: number;
  on: (options: DisplayOptions) => void;
}) {
  if (view !== 'grid' && view !== 'slider') return null;
  const slider = view === 'slider';
  const buttonSize = sliderSize ?? defaultSliderSize;
  const round = Math.ceil(buttonSize / 2);
  const defaultRadius =
    style.buttons === 'pill' ? round : style.buttons === 'text' ? 0 : Math.min(style.r, round);
  const columns = cols ?? (slider ? 1 : 2);
  return (
    <>
      <Range
        label={slider ? 'Gleichzeitig sichtbar' : 'Spalten'}
        n={columns}
        min={1}
        max={4}
        on={(cols) => on({ cols })}
      />
      {slider && total !== undefined && total <= columns ? (
        <>
          <small>
            {total < 2
              ? 'Zum Blättern brauchst du mindestens zwei Einträge.'
              : 'Bei voller Breite passen alle Einträge nebeneinander. Zeige weniger auf einmal, um zu blättern.'}
          </small>
          {total >= 2 && (
            <button className="btn small" onClick={() => on({ cols: total - 1 })}>
              Nur {total - 1} gleichzeitig anzeigen
            </button>
          )}
        </>
      ) : (
        <small>
          {slider &&
            total !== undefined &&
            `${total} Einträge. Ziehen, wischen oder mit den Pfeilen blättern. `}
          Auf schmalen Bildschirmen passt sich die Spaltenzahl automatisch an.
        </small>
      )}
      {slider && (
        <Choice
          label="Position der Slider-Navigation"
          value={sliderNav ?? 'center'}
          options={{ left: 'Links', center: 'Zentriert', right: 'Rechts', title: 'Gegenüber dem Titel' }}
          on={(position) => on({ sliderNav: position })}
        />
      )}
      {slider && (
        <div className="we-row">
          <Range
            label="Grösse der Slider-Buttons"
            n={buttonSize}
            min={28}
            max={56}
            on={(sliderSize) => on({ sliderSize })}
          />
          {sliderSize !== undefined && (
            <Tool icon="undo" title="Standardgrösse verwenden" run={() => on({ sliderSize: undefined })} />
          )}
        </div>
      )}
      {slider && (
        <div className="we-row">
          <Range
            label="Eckenradius der Slider-Buttons"
            n={sliderRadius ?? defaultRadius}
            min={0}
            max={28}
            on={(sliderRadius) => on({ sliderRadius })}
          />
          {sliderRadius !== undefined && (
            <Tool
              icon="undo"
              title="Radius der Vorlage verwenden"
              run={() => on({ sliderRadius: undefined })}
            />
          )}
        </div>
      )}
      {slider && (
        <Toggle
          label="Automatisch abspielen"
          value={autoplaySeconds !== undefined}
          on={(enabled) => on({ autoplaySeconds: enabled ? 5 : undefined })}
        />
      )}
      {slider && autoplaySeconds !== undefined && (
        <Range
          label="Wechselintervall in Sekunden"
          n={autoplaySeconds}
          min={2}
          max={30}
          on={(seconds) => on({ autoplaySeconds: seconds })}
        />
      )}
    </>
  );
}
function ActionPosition({
  label,
  title,
  value,
  on,
}: {
  label: string;
  title: string;
  value?: Block['linkPosition'];
  on: (position: Block['linkPosition']) => void;
}) {
  return (
    <>
      <Choice
        label={label}
        value={value ?? 'auto'}
        options={{
          auto: 'Wie der Abschnitt',
          left: 'Links',
          right: 'Rechts',
          title: 'Gegenüber dem Titel',
        }}
        on={(position) => on(position === 'auto' ? undefined : position)}
      />
      {value === 'title' && !title.trim() && (
        <small>Ohne Überschrift gilt die Position rechts unter dem Inhalt.</small>
      )}
    </>
  );
}

function PixelSize({
  label = 'Titelgrösse',
  min = 12,
  max = 140,
  value,
  fallback = 36,
  on,
}: {
  label?: string;
  min?: number;
  max?: number;
  value?: number;
  fallback?: number;
  on: (value?: number) => void;
}) {
  const id = useId();
  // Beim Tippen sind einstellige Zwischenwerte erlaubt, im Entwurf nur gültige Grössen.
  const [draft, setDraft] = useState<string>();
  return (
    <div className="we-field">
      <label id={id + '-label'} htmlFor={id}>
        {label} in px
      </label>
      <div className="we-size">
        <input
          id={id}
          type="number"
          min={min}
          max={max}
          placeholder="Auto"
          value={draft ?? value ?? ''}
          onChange={(event) => {
            const input = event.currentTarget;
            setDraft(input.validity.valid ? undefined : input.value);
            if (input.validity.valid) on(input.value ? input.valueAsNumber : undefined);
          }}
          onBlur={(event) => {
            const field = event.currentTarget;
            if (field.value && !field.validity.valid)
              on(Math.min(max, Math.max(min, Math.round(field.valueAsNumber))));
            setDraft(undefined);
          }}
        />
        <input
          type="range"
          aria-labelledby={id + '-label'}
          min={min}
          max={max}
          value={value ?? fallback}
          onChange={(event) => on(event.currentTarget.valueAsNumber)}
        />
        <Tool
          icon="undo"
          title={label + ' zurücksetzen'}
          disabled={value === undefined}
          run={() => on(undefined)}
        />
      </div>
    </div>
  );
}

type FrameOptions = Pick<Block, 'cardBorder' | 'sectionDivider'>;
function SectionBorders({
  value = {},
  style,
  on,
  cards = true,
}: {
  value?: FrameOptions;
  style: Website['style'];
  on: (patch: FrameOptions) => void;
  cards?: boolean;
}) {
  const border = style.cardBorder ?? true;
  const divider = style.sectionDivider ?? false;
  return (
    <>
      {cards && (
        <Toggle
          label="Kartenrahmen anzeigen"
          value={value.cardBorder ?? border}
          on={(enabled) => on({ cardBorder: enabled === border ? undefined : enabled })}
        />
      )}
      <Toggle
        label="Trennlinie anzeigen"
        value={value.sectionDivider ?? divider}
        on={(enabled) => on({ sectionDivider: enabled === divider ? undefined : enabled })}
      />
      {(value.sectionDivider !== undefined || (cards && value.cardBorder !== undefined)) && (
        <button
          type="button"
          className="btn small"
          onClick={() => on({ cardBorder: undefined, sectionDivider: undefined })}
        >
          Stilvorgabe übernehmen
        </button>
      )}
    </>
  );
}

export function BlockInspector({
  b,
  style,
  networks,
  contact,
  channelPosition,
  offers,
  football = [],
  streams,
  wishCount,
  update,
  picker,
  images,
  back,
  duplicate,
  classic,
  socialTemplate,
  remove,
}: {
  b: Block;
  style: Website['style'];
  networks?: Block['hiddenNetworks'];
  contact?: { messagesEnabled: boolean };
  channelPosition: NonNullable<Block['channels']>;
  offers: WebsiteOffers;
  football?: import('@aera/core/fm').Book[];
  streams: LiveChannel[];
  wishCount: number;
  update: (diff: Partial<Block>) => void;
  back: () => void;
  duplicate?: () => void;
  classic: () => void;
  socialTemplate: () => void;
  remove: () => void;
} & WithTools) {
  const hero = b.kind === 'hero';
  const social = b.social;
  const t = editorLabels(useLocale());
  const { text: titleColor, background } = blockColors(b, style);
  const items = b.entries ?? [];
  const gallery = (b.gallery ?? []).map((id, i) => ({ id, alt: b.galleryAlts?.[i] ?? null }));
  function setGallery(images: typeof gallery) {
    update({ gallery: images.map((image) => image.id), galleryAlts: images.map((image) => image.alt) });
  }
  const prefix = feeds[b.kind];
  const plans = b.kind === 'club';
  const stream = b.kind === 'live';
  const extra = b.kind === 'football' || b.kind === 'wishlist' || stream;
  const availableCount =
    b.kind === 'wishlist'
      ? wishCount
      : b.kind === 'football'
        ? football.filter((book) => !b.bookId || book.id === b.bookId).length
        : stream
          ? streams.filter((c) => !b.streamPlatform || c.platform === b.streamPlatform).length
          : plans
            ? offerItems(offers, { ...b, limit: undefined }).length
            : 0;
  const staticList = ['events', 'faq', 'links'].includes(b.kind);
  function countEntries() {
    if (extra) return Math.min(availableCount, b.limit ?? availableCount);
    if (plans) return offerItems(offers, b).length;
    if (b.kind === 'series') return gallery.length;
    if (b.kind === 'links') return b.items?.filter((l) => !l.hidden).length ?? 0;
    if (staticList) return items.length;
    return entriesFor(b, picker.targets).length;
  }
  const posts = b.kind === 'post' || b.kind === 'posts';
  const source = b.kind === 'forum' ? 'board:' : undefined;
  const rows = selectableEntries(b, picker.targets);
  const chosen = b.chosen ?? [];
  const manual = b.order === 'manual';
  const button = (second: boolean) => {
    const label = second ? 'second' : 'button',
      target = second ? 'secondTarget' : 'target';
    return (
      <div className="we-item">
        <Field
          label={second ? 'Zweiter Button' : 'Buttontext'}
          value={b[label]}
          on={(v) => update({ [label]: v })}
          placeholder="Optional"
        />
        <Target
          value={b[target]}
          picker={picker}
          on={(d) => update({ [target]: d.key, [label]: b[label] || d.title })}
        />
        {b[target] && (
          <button onClick={() => update({ [target]: undefined, [label]: '' })}>Button entfernen</button>
        )}
      </div>
    );
  };
  return (
    <>
      <div className="we-row we-inspector-head">
        <Tool icon="back" title="Alle Abschnitte" run={back} />
        <h3 className="we-fill">{b.social ? t('profile') : kinds[b.kind]}</h3>
        {duplicate && <Tool icon="copy" title="Duplizieren" run={duplicate} />}
        <Tool icon="trash" title="Löschen" run={remove} />
      </div>
      <div className="we-access we-stack">
        <Toggle label="Abschnitt anzeigen" value={b.visible} on={(visible) => update({ visible })} />
        <Choice
          label={t('visibility')}
          value={String(b.level ?? 0)}
          options={{ 0: t('all'), 1: t('followers'), 2: t('members') }}
          on={(v) => update({ level: Number(v) })}
        />
        {b.level ? <small>{t('notice')}</small> : null}
      </div>
      {b.social && (
        <SocialSettings
          profile={b.social}
          block={b}
          targets={picker.targets}
          change={(social) => update({ social })}
          classic={classic}
          template={socialTemplate}
        />
      )}
      {posts && <PostSource b={b} update={update} targets={picker.targets} />}
      {b.kind === 'rooms' && (
        <div className="we-row">
          <small className="we-fill">
            {rows.length
              ? 'Öffne einen Kanal in der Vorschau, um die Nachrichten zu lesen.'
              : 'Lege im Studio einen Kanal an oder aktiviere den Chat.'}{' '}
            <a href="/studio/chat" target="_blank" rel="noopener noreferrer">
              {rows.length ? 'Kanäle verwalten' : 'Chat einrichten'} ↗
            </a>
          </small>
          {rows.length > 0 && (
            <Tool icon="eye" title="Chat-Übersicht ansehen" run={() => picker.navigate('hub:chat')} />
          )}
        </div>
      )}
      {stream && (
        <>
          <Choice
            label="Plattform"
            value={b.streamPlatform ?? ''}
            options={{ '': 'Alle verknüpften Kanäle', ...PLATFORM_NAMES }}
            on={(value) => update({ streamPlatform: value || undefined })}
          />
          <small>
            Dieser Abschnitt erscheint nur während eines Streams. Verknüpfe deinen Kanal und aktiviere „Auf
            meiner Seite zeigen“.{' '}
            <a href="/studio/kanaele" target="_blank" rel="noopener noreferrer">
              Kanäle verwalten ↗
            </a>
          </small>
          <Toggle
            label="Trinkgeld und Mitgliedschaft anbieten"
            value={b.streamSupport !== false}
            on={(streamSupport) => update({ streamSupport })}
          />
        </>
      )}
      {extra && !stream && (
        <small>
          {b.kind === 'football'
            ? 'Die Hefte kommen aus dem Studio. Hier gestaltest du ihre Darstellung auf der Website.'
            : 'Hier erscheinen die öffentlichen Wünsche aus deiner Wunschliste.'}{' '}
          <a
            href={b.kind === 'football' ? '/studio/vereinsheft' : '/studio/wunschliste'}
            target="_blank"
            rel="noopener noreferrer"
          >
            {b.kind === 'football' ? 'Hefte verwalten' : 'Wünsche verwalten'} ↗
          </a>
        </small>
      )}
      {b.kind === 'football' && (football.length > 0 || b.bookId) && (
        <Choice
          label="Heft auswählen"
          value={b.bookId ?? ''}
          options={{
            '': 'Alle veröffentlichten Hefte',
            ...(b.bookId && !availableCount && { [b.bookId]: 'Nicht verfügbar' }),
            ...Object.fromEntries(football.map((book) => [book.id, book.title])),
          }}
          on={(id) => update({ bookId: id || undefined })}
        />
      )}
      {b.kind !== 'post' && (b.kind === 'series' || prefix || staticList || extra) && (
        <Panel title="Layout" icon="sidebar">
          {plans ? (
            <Choice
              label="Darstellung"
              value={b.view ?? ''}
              options={{ '': 'Automatisch', ...views }}
              on={(value) => update({ view: value || undefined })}
            />
          ) : (
            <Choice
              label="Darstellung"
              value={b.view ?? (stream ? 'card' : staticList ? 'list' : 'grid')}
              options={views}
              on={(view) => update({ view })}
            />
          )}
          {prefix && (
            <ActionPosition
              label={`Position von „${kinds[b.kind]} ansehen“`}
              title={b.title}
              value={b.linkPosition}
              on={(linkPosition) => update({ linkPosition })}
            />
          )}
          {!posts && (prefix || extra || (staticList && b.view && b.view !== 'list')) && (
            <Toggle
              label="Kartenhintergrund anzeigen"
              value={b.cardBackground !== false}
              on={(cardBackground) => update({ cardBackground })}
            />
          )}
          {plans && (
            <Choice
              label="Angebote anzeigen"
              value={manual ? 'manual' : (b.offers ?? 'all')}
              options={{
                all: 'Alle Angebote',
                memberships: 'Nur Mitgliedschaften',
                other: 'Weitere Angebote',
                manual: 'Stufen selbst auswählen',
              }}
              on={(v) =>
                update({
                  order: v === 'manual' ? 'manual' : undefined,
                  offers: v === 'manual' ? 'memberships' : v,
                  ...(v === 'manual' && !b.view && { view: 'grid' }),
                })
              }
            />
          )}
          {((b.view === 'slider' && plans && !manual) || (extra && !b.bookId && !stream)) && (
            <Choice
              label="Einträge insgesamt"
              value={String(b.limit ?? '')}
              options={{
                '': `Alle (${availableCount})`,
                ...Object.fromEntries(
                  Array.from({ length: Math.min(24, Math.max(availableCount, b.limit ?? 0)) }, (_, i) => [
                    i + 1,
                    String(i + 1),
                  ]),
                ),
              }}
              on={(value) => update({ limit: value ? Number(value) : undefined })}
            />
          )}
          {b.view === 'slider' && prefix && !posts && !plans && !manual && (
            <Range
              label="Einträge insgesamt"
              n={b.limit ?? 4}
              min={1}
              max={24}
              on={(limit) => update({ limit })}
            />
          )}
          <Columns
            view={b.view ?? (plans ? undefined : stream ? 'card' : staticList ? 'list' : 'grid')}
            cols={b.cols ?? (posts && b.postStyle !== 'classic' && b.view !== 'slider' ? 3 : undefined)}
            autoplaySeconds={b.autoplaySeconds}
            sliderNav={b.sliderNav}
            sliderRadius={b.sliderRadius}
            sliderSize={b.sliderSize}
            style={style}
            total={countEntries()}
            on={update}
          />
          {['series', 'shop', 'courses'].includes(b.kind) && (
            <Choice
              label="Bildformat"
              value={b.ratio ?? 'wideimg'}
              options={{ wideimg: 'Querformat', portrait: 'Hochformat', square: 'Quadratisch' }}
              on={(ratio) => update({ ratio })}
            />
          )}
        </Panel>
      )}
      {posts && (
        <Panel title={b.kind === 'post' ? 'Beitrag gestalten' : 'Karten gestalten'} icon="card">
          <PostAppearance b={b} update={update} />
        </Panel>
      )}
      <Panel icon="text" title={b.social ? t('profileText') : hero ? 'Titel & Text' : 'Abschnittstext'}>
        {hero && (
          <>
            {!b.social && (
              <Choice
                label="Anordnung"
                value={b.arrange ?? 'right'}
                options={arrangements}
                on={(arrange) => update({ arrange })}
              />
            )}
            <Field label={t('tagline')} value={b.kicker} on={(kicker) => update({ kicker })} />
          </>
        )}
        <Field
          label={b.social ? t('displayName') : b.kind === 'quote' ? 'Autor oder Quelle' : 'Überschrift'}
          value={b.title}
          on={(title) => update({ title })}
        />
        <Field
          label={b.social ? t('bio') : b.kind === 'quote' ? 'Zitat' : 'Text'}
          value={b.text}
          multi
          max={16000}
          on={(text) => update({ text })}
        />
      </Panel>
      <Panel icon="heading" title={b.kind === 'quote' ? 'Quelle gestalten' : 'Titel gestalten'}>
        <PixelSize
          value={b.titleSize}
          fallback={hero ? 56 : b.kind === 'quote' ? 14 : 36}
          on={(titleSize) => update({ titleSize })}
        />
        <small>
          Ohne eigenen Wert gilt die Vorlage. Sehr grosse Titel werden auf schmalen Bildschirmen verkleinert.
        </small>
        <Field
          label="Titelfarbe"
          type="color"
          value={b.titleColor ?? titleColor}
          on={(titleColor) => update({ titleColor })}
        />
        {b.titleColor && (
          <button onClick={() => update({ titleColor: undefined })}>Titelfarbe der Vorlage verwenden</button>
        )}
        {contrast(b.titleColor ?? titleColor, background) < MIN_CONTRAST && (
          <>
            <small role="alert">{t('contrast')}</small>
            <button onClick={() => update({ titleColor: textOn(background) })}>{t('readable')}</button>
          </>
        )}
      </Panel>
      {(hero || b.kind === 'bio') && (
        <Panel icon="picture" title={t('images')}>
          {hero && (
            <Media label={t('avatar')} images={images} id={b.avatar} on={(avatar) => update({ avatar })} />
          )}
          {hero && !b.social && b.arrange === 'plain' && (
            <small>Bei „Nur Text“ bleibt das Titelbild ausgeblendet.</small>
          )}
          {((hero && (b.social || b.arrange !== 'plain')) || b.kind === 'bio') && (
            <>
              <Media
                label={b.social ? t('cover') : b.img ? 'Bild wechseln' : 'Bild auswählen'}
                images={images}
                id={b.img}
                on={(img) => update(img === b.img ? { img } : { img, alt: undefined })}
              />
              {b.img && (
                <>
                  {social && (
                    <>
                      <PixelSize
                        label={t('coverHeight')}
                        {...socialCoverHeight.desktop}
                        value={social.coverHeight}
                        fallback={320}
                        on={(coverHeight) => update({ social: { ...social, coverHeight } })}
                      />
                      <PixelSize
                        label={t('phoneCoverHeight')}
                        {...socialCoverHeight.phone}
                        value={social.phoneCoverHeight}
                        fallback={180}
                        on={(phoneCoverHeight) => update({ social: { ...social, phoneCoverHeight } })}
                      />
                      <small>{t('heightHint')}</small>
                    </>
                  )}
                  <Field label={t('alt')} max={300} value={b.alt} on={(alt) => update({ alt })} />
                  {!b.alt?.trim() && <small>{t('descriptions')}</small>}
                  <Panel icon="crop" title="Bildausschnitt">
                    <Range
                      label="Zoom in %"
                      n={b.imageZoom ?? 100}
                      min={100}
                      max={300}
                      on={(imageZoom) => update({ imageZoom })}
                    />
                    <Range
                      label="Horizontal · links bis rechts"
                      n={b.focalX ?? 50}
                      min={0}
                      max={100}
                      on={(focalX) => update({ focalX })}
                    />
                    <Range
                      label="Vertikal · oben bis unten"
                      n={b.focal ?? 50}
                      min={0}
                      max={100}
                      on={(focal) => update({ focal })}
                    />
                    {(b.imageZoom ?? 100) === 100 && (
                      <small>
                        Bei 100 % lässt sich das Bild nur dort verschieben, wo es über den Rand reicht. Zoome
                        hinein, um es in beide Richtungen zu bewegen.
                      </small>
                    )}
                    <button
                      type="button"
                      className="btn small"
                      onClick={() => update({ imageZoom: undefined, focalX: undefined, focal: undefined })}
                    >
                      Bildausschnitt zurücksetzen
                    </button>
                  </Panel>
                </>
              )}
            </>
          )}
        </Panel>
      )}
      {contact && (
        <Panel icon="chat" title={t('actions')}>
          <Toggle
            label={t('follow')}
            value={b.showFollow !== false}
            on={(showFollow) => update({ showFollow })}
          />
          <Toggle
            label={t('message')}
            value={b.showMessage !== false}
            on={(showMessage) => update({ showMessage })}
          />
          {b.showMessage !== false && !contact.messagesEnabled && (
            <small>
              „Nachricht“ erscheint, sobald du im{' '}
              <a href="/studio/postfach" target="_blank" rel="noopener noreferrer">
                Postfach
              </a>{' '}
              Nachrichten zulässt.
            </small>
          )}
          {(b.showFollow !== false || b.showMessage !== false) && (
            <>
              <Choice
                label="Position der Kontaktbuttons"
                value={b.contactPosition ?? 'actions'}
                options={{
                  title: 'Unter dem Titel',
                  text: 'Unter dem Text',
                  actions: 'Unter den eigenen Buttons',
                }}
                on={(contactPosition) => update({ contactPosition })}
              />
              <Choice
                label="Ausrichtung der Kontaktbuttons"
                value={b.contactAlign ?? 'auto'}
                options={{ auto: 'Wie Titelbereich', left: 'Links', center: 'Zentriert', right: 'Rechts' }}
                on={(contactAlign) => update({ contactAlign })}
              />
            </>
          )}
        </Panel>
      )}
      {networks && (
        <Panel icon="share" title="Kanäle">
          <Choice
            label="Position im Titelbereich"
            value={channelPosition}
            options={{
              title: 'Unter dem Titel',
              text: 'Unter dem Text',
              actions: 'Unter den Buttons',
              hidden: 'Ausblenden',
            }}
            on={(channels) => update({ channels })}
          />
          {channelPosition !== 'hidden' && (
            <>
              <Choice
                label="Ausrichtung der Kanäle"
                value={b.channelAlign ?? 'auto'}
                options={{ auto: 'Wie Titelbereich', left: 'Links', center: 'Zentriert', right: 'Rechts' }}
                on={(channelAlign) => update({ channelAlign })}
              />
              <Choice
                label="Anzeige der Kanäle"
                value={b.channelDisplay ?? 'icons'}
                options={{ icons: 'Nur Symbole', both: 'Symbole und Namen', names: 'Nur Namen' }}
                on={(channelDisplay) => update({ channelDisplay })}
              />
              {b.channelDisplay !== 'names' && (
                <Range
                  label="Symbolgrösse in px"
                  n={b.channelSize ?? 23}
                  min={16}
                  max={40}
                  on={(channelSize) => update({ channelSize })}
                />
              )}
              {networks.map((name) => (
                <Toggle
                  key={name}
                  label={NETWORKS[name].name}
                  value={!b.hiddenNetworks?.includes(name)}
                  on={(visible) =>
                    update({
                      hiddenNetworks: visible
                        ? b.hiddenNetworks?.filter((network) => network !== name)
                        : [...(b.hiddenNetworks ?? []), name],
                    })
                  }
                />
              ))}
            </>
          )}
          {!networks.length && <small>Es sind noch keine öffentlichen Kanäle oder Profile verknüpft.</small>}
          <small>
            <a href="/studio/kanaele" target="_blank" rel="noopener noreferrer">
              Kanäle verwalten ↗
            </a>
            {' · '}
            <a href="/studio/design#netzwerke" target="_blank" rel="noopener noreferrer">
              Profile verwalten ↗
            </a>
          </small>
        </Panel>
      )}
      {b.kind === 'football' && (
        <Panel icon="library" title="Vereinsheft gestalten">
          <Choice
            label="Kartenstil"
            value={b.bookStyle ?? 'cover'}
            options={{ cover: 'Grosses Titelbild', compact: 'Kompakt' }}
            on={(bookStyle) => update({ bookStyle })}
          />
          {b.bookStyle !== 'compact' && (
            <Choice
              label="Bildformat"
              value={b.ratio ?? 'wideimg'}
              options={{ wideimg: 'Querformat', portrait: 'Hochformat', square: 'Quadratisch' }}
              on={(ratio) => update({ ratio })}
            />
          )}
          <Field
            label="Text auf der Karte"
            placeholder="Heft lesen"
            value={b.bookButton}
            on={(bookButton) => update({ bookButton })}
          />
          <Toggle
            label="Beschreibung und Hinweise anzeigen"
            value={b.meta !== false}
            on={(meta) => update({ meta })}
          />
          <Media label="Hintergrundbild" images={images} id={b.img} on={(img) => update({ img })} />
          {b.img && (
            <>
              <Range
                label="Bildausschnitt"
                n={b.focal ?? 50}
                min={0}
                max={100}
                on={(focal) => update({ focal })}
              />
              <Range
                label="Farbüberlagerung in %"
                n={b.overlay ?? 75}
                min={0}
                max={100}
                on={(overlay) => update({ overlay })}
              />
            </>
          )}
          <small>Hintergrund- und Schriftfarbe wählst du unter „Gestaltung“.</small>
        </Panel>
      )}
      {(b.kind === 'series' || (hero && !b.social && b.arrange === 'wall')) && (
        <Panel icon="picture" title="Galeriebilder">
          {gallery.map(({ id, alt }, i) => {
            const describe = (value: string | null) =>
              setGallery(gallery.map((image, j) => (i === j ? { id, alt: value } : image)));
            return (
              <div className="we-item" key={i}>
                <div className="we-row">
                  <img src={mediaPath(id, 'thumbnail')} alt={alt ?? b.alt ?? ''} />
                  <Move list={gallery} i={i} on={setGallery} />
                </div>
                {alt !== '' && (
                  <Field
                    label={t('alt') + ' ' + (i + 1)}
                    max={300}
                    value={alt ?? ''}
                    placeholder={hero ? undefined : b.alt}
                    on={(value) => describe(value || null)}
                  />
                )}
                <Toggle label={t('decoration')} value={alt === ''} on={(v) => describe(v ? '' : null)} />
                {alt !== '' && !alt?.trim() && <small>{t('describe')}</small>}
              </div>
            );
          })}
          <button
            className="btn small"
            disabled={gallery.length >= (hero ? 2 : 30)}
            onClick={() => images.choose((id) => setGallery([...gallery, { id, alt: null }]))}
          >
            + Foto hinzufügen
          </button>
        </Panel>
      )}
      {(b.kind === 'faq' || b.kind === 'events') && (
        <Panel icon="bullets" title="Einträge">
          {items.map((entry, i) => {
            const event = b.kind === 'events';
            const edit = (v: Partial<typeof entry>) =>
              update({ entries: items.map((e, j) => (i === j ? { ...e, ...v } : e)) });
            return (
              <div key={i} className="we-item">
                <Field
                  label={event ? 'Termin' : 'Frage'}
                  max={200}
                  value={entry.heading}
                  on={(heading) => edit({ heading })}
                />
                <Field
                  label={event ? 'Datum' : 'Antwort'}
                  max={2000}
                  type={event ? 'date' : 'text'}
                  multi={!event}
                  value={entry.body}
                  on={(body) => edit({ body })}
                />
                <div className="we-row">
                  <Move list={items} i={i} on={(entries) => update({ entries })} />
                </div>
              </div>
            );
          })}
          <button
            className="btn small"
            disabled={items.length >= 50}
            onClick={() => update({ entries: [...items, { heading: '', body: '' }] })}
          >
            + Eintrag hinzufügen
          </button>
        </Panel>
      )}
      {(b.kind === 'links' || b.social) && (
        <Panel icon="link" title={b.social ? t('links') : 'Links verwalten'}>
          <ListLinks list={b.items ?? []} on={(items) => update({ items })} picker={picker} />
        </Panel>
      )}
      {prefix && !posts && (!plans || manual) && (
        <Panel icon="posts" title="Inhalte auswählen">
          {source && (
            <Choice
              label="Forum"
              value={b.filter ?? ''}
              options={{
                '': 'Alle',
                ...Object.fromEntries(
                  picker.targets.filter((d) => d.key.startsWith(source)).map((d) => [d.key, d.title]),
                ),
              }}
              on={(key) => update({ filter: key || undefined, chosen: [] })}
            />
          )}
          {!plans && (
            <Choice
              label="Reihenfolge"
              value={b.order === 'manual' || b.order === 'reverse' ? b.order : 'new'}
              options={{
                new: b.kind === 'rooms' ? 'Wie im Chat' : 'Automatisch · neueste zuerst',
                reverse: b.kind === 'rooms' ? 'Umgekehrte Kanalreihenfolge' : 'Automatisch · älteste zuerst',
                manual: 'Eigene Auswahl',
              }}
              on={(order) => update({ order })}
            />
          )}
          {manual ? (
            <>
              {chosen.map((k, i) => (
                <div className="we-row" key={k}>
                  <span className="we-fill">{rows.find((d) => d.key === k)?.title ?? 'Nicht verfügbar'}</span>
                  <Move list={chosen} i={i} on={(chosen) => update({ chosen })} />
                </div>
              ))}
              {rows
                .filter((d) => !chosen.includes(d.key))
                .map((d) => (
                  <button
                    className="we-pick"
                    key={d.key}
                    disabled={chosen.length >= 24}
                    onClick={() => update({ chosen: [...chosen, d.key] })}
                  >
                    + {b.kind === 'forum' && (d.key.startsWith('board:') ? 'Forum · ' : 'Thema · ')}
                    {d.title}
                  </button>
                ))}
            </>
          ) : b.view !== 'slider' ? (
            <Range label="Anzahl" n={b.limit ?? 4} min={1} max={24} on={(limit) => update({ limit })} />
          ) : null}
          {!rows.length && b.kind !== 'rooms' && (
            <small>Für diese Auswahl gibt es noch keine veröffentlichten Inhalte.</small>
          )}
          {!plans && (
            <Toggle
              label={b.kind === 'rooms' ? 'Kanalbeschreibung anzeigen' : 'Zusatzinformationen'}
              value={b.meta !== false}
              on={(meta) => update({ meta })}
            />
          )}
        </Panel>
      )}
      <Panel icon="link" title="Buttons & Links">
        {(b.button || b.second) && (
          <ActionPosition
            label="Position der Buttons"
            title={b.title}
            value={b.buttonPosition}
            on={(buttonPosition) => update({ buttonPosition })}
          />
        )}
        {button(false)}
        {button(true)}
      </Panel>
      <Panel icon="palette" title="Gestaltung">
        <SectionBorders
          value={b}
          style={style}
          on={update}
          cards={!!(prefix || staticList || extra || b.kind === 'post')}
        />
        <Choice
          label="Fläche"
          value={b.tone ?? 'plain'}
          options={{
            plain: 'Seitenfarbe',
            soft: 'Abgesetzt',
            accent: 'Akzentfarbe',
            flip: 'Umgekehrt',
            custom: 'Eigene Farben',
          }}
          on={(tone) =>
            update({ tone, background: b.background ?? '#ffffff', foreground: b.foreground ?? '#15161b' })
          }
        />
        {b.tone === 'custom' && (
          <div className="we-row">
            <Field
              type="color"
              label="Hintergrund"
              value={b.background}
              on={(background) => update({ background })}
            />
            <Field
              type="color"
              label="Schrift"
              value={b.foreground}
              on={(foreground) => update({ foreground })}
            />
          </div>
        )}
        {b.tone === 'custom' && contrast(titleColor, background) < MIN_CONTRAST && (
          <button onClick={() => update({ foreground: textOn(background) })}>{t('readable')}</button>
        )}
        <Choice
          label="Ausrichtung"
          value={b.align ?? 'auto'}
          options={{ auto: 'Vorlage', left: 'Links', center: 'Zentriert', right: 'Rechts' }}
          on={(align) => update({ align })}
        />
        {b.kind === 'bio' && (
          <Choice
            label="Bildposition"
            value={b.side ?? 'auto'}
            options={{ auto: 'Vorlage', left: 'Links', right: 'Rechts' }}
            on={(side) => update({ side })}
          />
        )}
        <Range label="Innenabstand" n={b.pad ?? 32} min={8} max={100} on={(pad) => update({ pad })} />
        {b.pad && <button onClick={() => update({ pad: undefined })}>Seitenabstand verwenden</button>}
      </Panel>
    </>
  );
}

export function StyleInspector({
  site,
  images,
  counts,
  tiers,
  update,
}: {
  site: Website;
  images: Images;
  tiers: Tier[];
  counts: Partial<Record<LayoutSection | 'posts' | 'goal', number>>;
  update: (v: Partial<Website>) => void;
}) {
  const s = site.style;
  const t = editorLabels(useLocale());
  const header = headerColors(site);
  const managed = managedAreas(site);
  const automatic = extraSections.filter((key) => counts[key] && !(key === 'live' && managed.includes(key)));
  const style = (v: Partial<typeof s>) => update({ style: { ...s, ...v } });
  const article = (v: Website['article']) => update({ article: { ...site.article, ...v } });
  return (
    <>
      <h3>Marke & Design</h3>
      <Field label="Website-Name" value={site.brand} on={(brand) => update({ brand })} />
      <div className="we-item">
        <Media
          label="Logo"
          images={images}
          id={site.logo}
          logoColor={site.logoColor}
          allowSvg
          on={(logo, svg) =>
            update({ logo, logoIsSvg: logo && svg ? true : undefined, logoColor: undefined })
          }
        />
        {site.logo && site.logoIsSvg ? (
          <>
            <Toggle
              label="Logofarbe anpassen"
              value={!!site.logoColor}
              on={(enabled) => update({ logoColor: enabled ? s.color : undefined })}
            />
            {site.logoColor && (
              <>
                <Field
                  label={`Logofarbe · ${site.logoColor}`}
                  type="color"
                  value={site.logoColor}
                  on={(logoColor) => update({ logoColor })}
                />
                <button onClick={() => update({ logoColor: undefined })}>
                  Originalfarben wiederherstellen
                </button>
              </>
            )}
            <small>Die Farbe gilt für alle sichtbaren Flächen. Transparente Bereiche bleiben frei.</small>
          </>
        ) : site.logo ? (
          site.logoColor && (
            <button onClick={() => update({ logoColor: undefined })}>Originalbild verwenden</button>
          )
        ) : (
          <small>SVG, PNG, JPG oder WebP. SVG-Logos kannst du hier umfärben.</small>
        )}
      </div>
      <div className="we-palettes">
        {(Object.keys(styles) as (keyof typeof styles)[]).map((key) => {
          const p = styles[key];
          return (
            <button key={key} style={{ background: p.bg, color: p.ink }} onClick={() => style(palette(key))}>
              <i style={{ background: p.color }} />
              {p.name}
            </button>
          );
        })}
      </div>
      <div className="we-row">
        <Field label="Grund" type="color" value={s.bg} on={(bg) => style({ bg })} />
        <Field label="Text" type="color" value={s.ink} on={(ink) => style({ ink })} />
        <Field label="Akzent" type="color" value={s.color} on={(color) => style({ color })} />
      </div>
      {contrast(s.ink, s.bg) < MIN_CONTRAST && (
        <>
          <small role="alert">Bitte erhöhe den Kontrast zwischen Text und Hintergrund.</small>
          <button onClick={() => style({ ink: textOn(s.bg) })}>{t('readable')}</button>
        </>
      )}
      <Panel icon="text" title="Schrift & Abstände" open>
        <Choice label="Überschriften" value={s.font} options={fonts} on={(font) => style({ font })} />
        <Choice
          label="Fliesstext"
          value={s.bodyFont ?? 'sans'}
          options={fonts}
          on={(bodyFont) => style({ bodyFont })}
        />
        <Range label="Titelgrösse" n={s.scale ?? 100} min={65} max={140} on={(scale) => style({ scale })} />
        <Range label="Textgrösse" n={s.size ?? 100} min={80} max={140} on={(size) => style({ size })} />
        <Range label="Seitenrand" n={s.inset ?? 5} min={1} max={15} on={(inset) => style({ inset })} />
        <Range label="Abstand" n={s.gap} min={8} max={100} on={(gap) => style({ gap })} />
        <Range label="Rundung" n={s.r} min={0} max={60} on={(r) => style({ r })} />
        <Choice
          label="Buttons"
          value={s.buttons ?? 'solid'}
          options={{ solid: 'Gefüllt', outline: 'Umrandet', pill: 'Rund', text: 'Textlink' }}
          on={(buttons) => style({ buttons })}
        />
      </Panel>
      <Panel icon="bullets" title="Header & Navigation">
        <PixelSize
          label="Headerhöhe"
          value={site.headerHeight}
          fallback={80}
          min={48}
          max={200}
          on={(headerHeight) => update({ headerHeight })}
        />
        <small>Bei langen Menüs wächst der Header mit. Ohne eigenen Wert gilt die Vorlage.</small>
        <div className="we-row">
          <Field
            label="Header-Hintergrund"
            type="color"
            value={header.background}
            on={(headerBackground) => update({ headerBackground })}
          />
          <Field
            label="Header-Textfarbe"
            type="color"
            value={header.text}
            on={(headerColor) => update({ headerColor })}
          />
          <Tool
            icon="undo"
            title="Headerfarben zurücksetzen"
            disabled={!site.headerBackground && !site.headerColor}
            run={() => update({ headerBackground: undefined, headerColor: undefined })}
          />
        </div>
        {contrast(header.text, header.background) < MIN_CONTRAST && (
          <>
            <small role="alert">Bitte erhöhe den Kontrast zwischen Header-Text und Hintergrund.</small>
            <button onClick={() => update({ headerColor: textOn(header.background) })}>
              {t('readable')}
            </button>
          </>
        )}
        <Toggle
          label="Trennlinie unter dem Header"
          value={site.headerDivider ?? s.sectionDivider ?? false}
          on={(headerDivider) => update({ headerDivider })}
        />
        <PixelSize
          label="Menüschrift"
          min={12}
          max={24}
          fallback={16}
          value={site.headerMenuSize}
          on={(headerMenuSize) => update({ headerMenuSize })}
        />
        <Choice
          label="Menü"
          value={site.menuStyle ?? 'normal'}
          options={{ normal: 'Horizontal', compact: 'Kompakt', center: 'Zentriert' }}
          on={(menuStyle) => update({ menuStyle })}
        />
        {site.menuStyle === 'compact' && (
          <Choice
            label="Ausrichtung im Kompaktmenü"
            value={site.menuDirection ?? 'vertical'}
            options={{ vertical: 'Vertikal', horizontal: 'Horizontal' }}
            on={(menuDirection) => update({ menuDirection })}
          />
        )}
        <Toggle label="Menü oben fixieren" value={!!site.sticky} on={(sticky) => update({ sticky })} />
      </Panel>
      <Panel icon="card" title="Rahmen & Trennlinien">
        <Toggle
          label="Kartenrahmen anzeigen"
          value={s.cardBorder ?? true}
          on={(cardBorder) => style({ cardBorder })}
        />
        <Toggle
          label="Trennlinien anzeigen"
          value={s.sectionDivider ?? false}
          on={(sectionDivider) => style({ sectionDivider })}
        />
        <small>
          Gilt für die ganze Website. Unter „Aufbau“ kannst du die Gestaltung einzelner Abschnitte anpassen.
        </small>
      </Panel>
      <FooterInspector site={site} update={update} />
      {automatic.length > 0 && (
        <Panel icon="automation" title="Automatische Abschnitte">
          {automatic.map((key) => {
            const own = site.extraStyles?.[key];
            const change = (patch: Pick<Block, 'titleSize' | 'cardBackground'> & FrameOptions) =>
              update({ extraStyles: { ...site.extraStyles, [key]: { ...own, ...patch } } });
            return (
              <fieldset className="we-item" key={key}>
                <legend>{key === 'goal' ? 'Finanzierungsziel' : hubNames[key]}</legend>
                <PixelSize value={own?.titleSize} on={(titleSize) => change({ titleSize })} />
                <SectionBorders value={own} style={s} on={change} cards={key !== 'live'} />
                {key !== 'live' && (
                  <Toggle
                    label="Kartenhintergrund anzeigen"
                    value={own?.cardBackground !== false}
                    on={(cardBackground) => change({ cardBackground })}
                  />
                )}
              </fieldset>
            );
          })}
        </Panel>
      )}
      <Panel icon="page" title="Bereichsseiten">
        <small>Die Übersichtsseiten lassen sich unabhängig von den einzelnen Abschnitten gestalten.</small>
        {layoutSections.map((key) => {
          if ((key === 'football' || key === 'wishlist' || key === 'live') && managed.includes(key))
            return null;
          const layout = site.hubs?.[key];
          const set = (next: typeof layout) => {
            const hubs = { ...site.hubs };
            if (next) hubs[key] = next;
            else delete hubs[key];
            update({ hubs });
          };
          return (
            <div className="we-item" key={key}>
              <Choice
                label={hubNames[key]}
                value={layout?.view ?? ''}
                options={{ '': 'Automatisch', ...views }}
                on={(view) => set(view ? { ...layout, view } : undefined)}
              />
              {layout && (
                <Columns
                  view={layout.view}
                  cols={layout.cols}
                  autoplaySeconds={layout.autoplaySeconds}
                  sliderNav={layout.sliderNav}
                  sliderRadius={layout.sliderRadius}
                  sliderSize={layout.sliderSize}
                  style={s}
                  total={counts[key]}
                  on={(options) => set({ ...layout, ...options })}
                />
              )}
            </div>
          );
        })}
      </Panel>
      <Panel icon="posts" title="Beitragsseiten">
        <Choice
          label="Übersicht"
          value={site.article?.list ?? ''}
          options={{ '': 'Wie im Studio', ...views }}
          on={(v) => article({ list: v || undefined })}
        />
        <Columns
          view={site.article?.list}
          cols={site.article?.cols}
          autoplaySeconds={site.article?.autoplaySeconds}
          sliderNav={site.article?.sliderNav}
          sliderRadius={site.article?.sliderRadius}
          sliderSize={site.article?.sliderSize}
          style={s}
          total={counts.posts}
          on={article}
        />
        <Choice
          label="Lesebreite"
          value={site.article?.width ?? 'normal'}
          options={{ normal: 'Standard', narrow: 'Schmal', full: 'Breit' }}
          on={(width) => article({ width })}
        />
        <Toggle
          label="Datum und Autor"
          value={site.article?.byline !== false}
          on={(byline) => article({ byline })}
        />
        <Toggle
          label="Passende Produkte"
          value={site.article?.related !== false}
          on={(related) => article({ related })}
        />
        <Toggle
          label="Kommentare unter Beiträgen"
          value={site.article?.forum !== false}
          on={(forum) => article({ forum })}
        />
        <GiftSettings
          gift={site.article?.gift}
          tiers={tiers}
          images={images}
          on={(gift) => article({ gift })}
        />
      </Panel>
    </>
  );
}
