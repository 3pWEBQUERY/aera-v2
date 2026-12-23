'use client';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import { PAGE_LAYOUTS } from '@aera/core/page';
import { contrast, MIN_CONTRAST, PAGE_FONTS, PAGE_MODES, textOn } from '@aera/core/theme';
import { useId, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { imagePath } from '@/lib/images';
import type { PostView, PublicPage, Theme } from '@/lib/types';
import { useArea } from '../area/area';
import { ColorPicker } from '../color-picker';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { Looks } from '../looks';
import { Site, type SiteLinks } from '../site';
import { useAction } from '../use-action';
import { useAutosave } from '../use-autosave';
import { useUpload } from '../use-upload';
import { Shell } from './shell';

const NOWHERE: SiteLinks = {
  home: '#',
  post: () => '#',
  product: () => '#',
  delivery: () => '#',
  message: '#',
  list: () => '#',
  follow: null,
  signIn: () => null,
  older: null,
};
type Change = Partial<Omit<Theme, 'logo'>>;

/** Farben, Schrift, Logo und Ansicht der eigenen Seite, mit der echten Seite als Vorschau (S-4). */
export function Design({ page, posts }: { page: PublicPage; posts: PostView[] }) {
  const messages = useMessages();
  const { studio, area, account } = messages;
  const t = studio.looks;
  const locale = useLocale();
  const { data, refresh } = useArea();
  const [theme, setTheme] = useState(data.theme);
  /** Was noch nicht gesichert ist. Mehrere rasche Änderungen gehen zusammen weg. */
  const open = useRef<Change>({});
  const { status, later } = useAutosave<Change>(async (change) => {
    await api('PATCH', '/creators/me/theme', change);
    open.current = Object.fromEntries(
      Object.entries(open.current).filter(([key, value]) => change[key as keyof Change] !== value),
    );
  });
  const [scheme, setScheme] = useState<'light' | 'dark' | null>(null);
  const id = useId();

  const { background_color: background, text_color: text } = theme;
  const unreadable = Boolean(background && text && contrast(background, text) < MIN_CONTRAST);
  function change(part: Change) {
    const next = { ...theme, ...part };
    setTheme(next);
    open.current = { ...open.current, ...part };
    const { background_color, text_color } = next;
    if (background_color && text_color && contrast(background_color, text_color) < MIN_CONTRAST) return;
    later(open.current);
  }

  const fan = background ? null : scheme;
  return (
    <Shell
      view="design"
      actions={
        <span className={status === 'error' ? 'save-note err' : 'save-note'} role="status">
          {status === 'error' ? area.unsaved : status === 'saving' ? area.saving : area.saved}
        </span>
      }
    >
      <div className="design">
        <div className="design-form">
          <section className="panel" aria-labelledby={`${id}-colors`}>
            <header>
              <h2 id={`${id}-colors`}>{t.colors}</h2>
            </header>
            <div className="inner">
              <fieldset>
                <legend>{t.accent}</legend>
                <ColorPicker
                  value={theme.accent_color}
                  onChange={(accent_color) => change({ accent_color })}
                />
              </fieldset>
              <Toggle
                title={t.ownBackground}
                text={t.ownBackgroundText}
                checked={background !== null}
                onChange={(on) =>
                  change({ background_color: on ? '#fbf6ec' : null, ...(!on && { text_color: null }) })
                }
              />
              {background ? (
                <>
                  <fieldset>
                    <legend className="vh">{t.ownBackground}</legend>
                    <ColorPicker
                      value={background}
                      colors={t.backgrounds}
                      onChange={(background_color) => change({ background_color })}
                    />
                  </fieldset>
                  <Toggle
                    title={t.ownText}
                    text={t.ownTextText}
                    checked={text !== null}
                    onChange={(on) => change({ text_color: on ? textOn(background) : null })}
                  />
                  {text && (
                    <fieldset>
                      <legend className="vh">{t.ownText}</legend>
                      <ColorPicker
                        value={text}
                        colors={t.texts}
                        onChange={(text_color) => change({ text_color })}
                      />
                    </fieldset>
                  )}
                  <p className="err" role="alert">
                    {unreadable && t.lowContrast}
                  </p>
                </>
              ) : (
                <fieldset>
                  <legend>{t.scheme}</legend>
                  <div className="scheme-choice">
                    {PAGE_MODES.map((mode) => (
                      <label key={mode}>
                        <input
                          type="radio"
                          name={`${id}-mode`}
                          checked={theme.mode === mode}
                          onChange={() => change({ mode })}
                        />
                        {t.schemes[mode]}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
            </div>
          </section>

          <section className="panel" aria-labelledby={`${id}-font`}>
            <header>
              <h2 id={`${id}-font`}>{t.font}</h2>
            </header>
            <div className="inner">
              <div className="fonts" role="radiogroup" aria-labelledby={`${id}-font`}>
                {PAGE_FONTS.map((font) => (
                  <label key={font}>
                    <span className={`sample font-${font}`} aria-hidden="true">
                      {data.creator.name}
                    </span>
                    <span className="look-name">
                      <input
                        type="radio"
                        name={`${id}-font`}
                        checked={theme.font === font}
                        onChange={() => change({ font })}
                      />
                      <strong>{t.fonts[font][0]}</strong>
                    </span>
                    <small>{t.fonts[font][1]}</small>
                  </label>
                ))}
              </div>
            </div>
          </section>

          <section className="panel" aria-labelledby={`${id}-logo`}>
            <header>
              <h2 id={`${id}-logo`}>{t.logo}</h2>
              <p className="sub">{t.logoText}</p>
            </header>
            <div className="inner">
              <Logo
                logo={theme.logo}
                onChange={(logo) => {
                  setTheme((now) => ({ ...now, logo }));
                  refresh();
                }}
              />
            </div>
          </section>

          <section className="panel" aria-label={account.layout}>
            <div className="inner">
              <Looks
                title={account.layout}
                hint={account.layoutHint}
                options={PAGE_LAYOUTS.map(
                  (value) => [value, account.layouts[value][0]!, account.layouts[value][1]] as const,
                )}
                value={theme.layout}
                onChange={(layout) => change({ layout })}
              />
            </div>
          </section>

          {page.show_platform_badge && (
            <section className="panel" aria-labelledby={`${id}-foot`}>
              <header>
                <h2 id={`${id}-foot`}>{t.foot}</h2>
                <p className="sub">{t.footText}</p>
              </header>
            </section>
          )}
        </div>

        <section className="design-view" aria-labelledby={`${id}-preview`}>
          <div className="between">
            <h2 id={`${id}-preview`}>{t.preview}</h2>
            {!background && theme.mode === 'auto' && (
              <div className="segments" role="group" aria-label={t.previewScheme}>
                {(['light', 'dark'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={scheme === value}
                    onClick={() => setScheme(scheme === value ? null : value)}
                  >
                    {account.modes[value]}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="design-page" tabIndex={0} role="region" aria-labelledby={`${id}-preview`}>
            <div inert>
              <Site
                page={{
                  ...page,
                  theme: { ...theme, ...(fan && theme.mode === 'auto' && { mode: fan }) },
                }}
                posts={posts}
                collections={[]}
                t={messages}
                locale={locale}
                links={NOWHERE}
                preview
              />
            </div>
          </div>
        </section>
      </div>
    </Shell>
  );
}

const Toggle = ({
  title,
  text,
  checked,
  onChange,
}: {
  title: string;
  text: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) => (
  <label className="switch-row">
    <span>
      <strong>{title}</strong>
      <small>{text}</small>
    </span>
    <input
      className="switch"
      type="checkbox"
      role="switch"
      checked={checked}
      onChange={({ target }) => onChange(target.checked)}
    />
  </label>
);

function Logo({ logo, onChange }: { logo: Theme['logo']; onChange: (logo: Theme['logo']) => void }) {
  const messages = useMessages();
  const t = messages.studio.looks;
  const input = useRef<HTMLInputElement>(null);
  const picture = useUpload('public_image');
  const { run, error } = useAction();
  const save = (logo_media_id: string | null) =>
    run('save', async () =>
      onChange((await api<Theme>('PATCH', '/creators/me/theme', { logo_media_id })).logo),
    );
  return (
    <>
      <div className="logo-row">
        {logo && <img className="cp-logo" src={imagePath(logo)} alt={t.logo} />}
        <button
          type="button"
          className="btn"
          aria-disabled={picture.busy}
          onClick={() => !picture.busy && input.current?.click()}
        >
          <Icon name="art" size={18} />
          {picture.busy ? messages.area.uploading : logo ? t.logoChange : t.logoAdd}
        </button>
        {logo && !picture.busy && (
          <button type="button" className="btn quiet" onClick={() => save(null)}>
            {t.logoRemove}
          </button>
        )}
        <input
          ref={input}
          type="file"
          hidden
          accept={IMAGE_TYPES.join(',')}
          data-testid="logo-file"
          onChange={async ({ target }) => {
            const file = target.files?.[0];
            target.value = '';
            if (!file || !picture.valid(file)) return;
            const media = await picture.upload(file);
            if (media) await save(media.id);
          }}
        />
      </div>
      <p className="err" role="alert">
        {picture.error || error}
      </p>
    </>
  );
}
