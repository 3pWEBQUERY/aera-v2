'use client';
import { PAGE_LAYOUTS } from '@aera/core/page';
import { contrast, MIN_CONTRAST, PAGE_FONTS, PAGE_MODES, textOn } from '@aera/core/theme';
import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { autosaveApi } from '@/lib/autosave';
import type { PostView, PublicPage, Theme } from '@/lib/types';
import { useArea } from '../area/area';
import { ColorPicker } from '../color-picker';
import { useLocale, useMessages } from '../i18n';
import { Looks } from '../looks';
import { PageLogo } from '../page-logo';
import { Site } from '../site';
import { useAreaAutosave } from '../use-autosave';
import { PicturePicker } from './picture-picker';
import { NOWHERE, Preview } from './preview';
import { Saving } from './saving';
import { SocialProfiles, type ProfileImport } from './social-profiles';
import { Shell } from './shell';
import { Toggle } from './toggle';

type Change = Partial<Omit<Theme, 'logo'>>;

/** Farben, Schrift, Logo und Ansicht der eigenen Seite, mit der echten Seite als Vorschau (S-4). */
export function Design({
  page,
  posts,
  profiles,
}: {
  page: PublicPage;
  posts: PostView[];
  profiles: ProfileImport;
}) {
  const messages = useMessages();
  const { studio, account } = messages;
  const t = studio.looks;
  const locale = useLocale();
  const { data, refresh } = useArea();
  const [theme, setTheme] = useState(data.theme);
  /** Was noch nicht gesichert ist. Mehrere rasche Änderungen gehen zusammen weg. */
  const open = useRef<Change>({});
  const version = (saved: Theme) =>
    JSON.stringify([
      saved.accent_color,
      saved.background_color,
      saved.text_color,
      saved.font,
      saved.layout,
      saved.mode,
      saved.hide_platform_badge,
      saved.logo_color,
    ]);
  const { status, later, settle, recovery, adopt } = useAreaAutosave<Change>(data, 'design', {
    version: version(data.theme),
    check: async () => version(await autosaveApi<Theme>('GET', '/creators/me/theme')),
    send: async (change) => {
      const saved = await autosaveApi<Theme>('PATCH', '/creators/me/theme', change, {
        'x-workspace': data.creator.id,
      });
      open.current = Object.fromEntries(
        Object.entries(open.current).filter(([key, value]) => change[key as keyof Change] !== value),
      );
      return version(saved);
    },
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

  const paid = data.creator.plan_access.hide_badge;
  const fan = background ? null : scheme;
  // In der geteilten Ansicht steht der Name über dem abgedunkelten Bild oder direkt auf der Akzentfarbe.
  const initialLogoColor =
    theme.layout === 'split'
      ? page.creator.cover
        ? '#ffffff'
        : textOn(theme.accent_color)
      : background
        ? textOn(background)
        : theme.accent_color;
  return (
    <Shell
      view="design"
      actions={
        <>
          <Saving status={status} />
          {recovery}
          {!data.user.team && (
            <Link href="/studio/website" className="btn small">
              {locale === 'de' ? 'Website-Editor' : 'Website editor'}
            </Link>
          )}
        </>
      }
    >
      {page.website && (
        <p className="muted">
          {locale === 'de'
            ? 'Deine individuelle Website ist aktiv. Hier bearbeitest du das klassische Design und die gemeinsamen Profileinstellungen.'
            : 'Your custom website is active. Here you can edit the classic design and shared profile settings.'}
        </p>
      )}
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
              <PicturePicker
                image={theme.logo}
                className="cp-logo"
                texts={{ image: t.logo, add: t.logoAdd, change: t.logoChange, remove: t.logoRemove }}
                testId="logo-file"
                allowSvg
                preview={<PageLogo theme={theme} label={t.logo} />}
                onChange={async (logo_media_id, svg) => {
                  await settle();
                  const { logo, logo_is_svg, logo_color } = await api<Theme>('PATCH', '/creators/me/theme', {
                    logo_media_id,
                    logo_is_svg: svg,
                  });
                  delete open.current.logo_color;
                  adopt(version({ ...theme, logo, logo_is_svg, logo_color }));
                  setTheme((now) => ({ ...now, logo, logo_is_svg, logo_color }));
                  refresh();
                }}
              />
              {theme.logo && theme.logo_is_svg && (
                <div role="group" aria-label={t.logoColor}>
                  <Toggle
                    title={t.logoColor}
                    text={t.logoOriginal}
                    checked={theme.logo_color !== null}
                    onChange={(on) => change({ logo_color: on ? initialLogoColor : null })}
                  />
                  {theme.logo_color && (
                    <ColorPicker
                      colors={{
                        ...messages.onboarding.colors,
                        '#ffffff': t.texts['#ffffff'],
                        '#0f1115': t.texts['#0f1115'],
                      }}
                      value={theme.logo_color}
                      onChange={(logo_color) => change({ logo_color })}
                    />
                  )}
                </div>
              )}
            </div>
          </section>

          <SocialProfiles
            {...profiles}
            links={theme.social_links}
            settle={settle}
            saved={(social_links) => setTheme((now) => ({ ...now, social_links }))}
          />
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

          <section className="panel" aria-labelledby={`${id}-foot`}>
            <header>
              <h2 id={`${id}-foot`}>{t.foot}</h2>
              {!paid && <p className="sub">{t.footText}</p>}
            </header>
            <div className="inner">
              {paid ? (
                <Toggle
                  title={t.badge}
                  text={t.badgeText}
                  checked={!theme.hide_platform_badge}
                  onChange={(on) => change({ hide_platform_badge: !on })}
                />
              ) : (
                <div>
                  <Link className="btn small" href="/studio/tarif">
                    {t.footAction}
                  </Link>
                </div>
              )}
            </div>
          </section>
        </div>

        <Preview
          tools={
            !background &&
            theme.mode === 'auto' && (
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
            )
          }
        >
          <Site
            page={{
              ...page,
              show_platform_badge: !(paid && theme.hide_platform_badge),
              theme: { ...theme, ...(fan && theme.mode === 'auto' && { mode: fan }) },
            }}
            posts={posts}
            collections={[]}
            t={messages}
            locale={locale}
            links={NOWHERE}
            preview
          />
        </Preview>
      </div>
    </Shell>
  );
}
