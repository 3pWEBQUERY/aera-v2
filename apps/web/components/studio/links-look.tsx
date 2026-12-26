'use client';
import {
  backgroundText,
  DIM_MAX,
  DIM_MIN,
  LINK_HEADERS,
  LINK_PRESETS,
  LINK_SHAPES,
  LINK_STYLES,
  type LinkPreset,
} from '@aera/core/link-page';
import { PAGE_FONTS, type PageFont } from '@aera/core/theme';
import { useId } from 'react';
import { linkLook } from '@/lib/link-look';
import type { LinkLook, PublicPage } from '@/lib/types';
import { useArea } from '../area/area';
import { ColorPicker } from '../color-picker';
import { useMessages } from '../i18n';
import { BlockPicture, Choice, Field } from './links-fields';
import { Toggle } from './toggle';

type Kind = 'page' | 'color' | 'gradient' | 'image';
const PRESET_KEYS = ['background', 'accent_color', 'font', 'shape', 'style'] as const;
const DIM = DIM_MIN + 5;

/** Aussehen der Link-Seite: Vorlagen, Hintergrund, Knöpfe, Schrift und Kopf. */
export function LinkLooks({
  look,
  creator,
  onChange,
}: {
  look: LinkLook;
  creator: PublicPage['creator'];
  onChange: (change: Partial<LinkLook>) => void;
}) {
  const { linkStudio: t, studio } = useMessages();
  const { theme } = useArea().data;
  const id = useId();
  const { background } = look;
  const kind: Kind = background?.kind ?? 'page';
  const all = (preset: LinkPreset): Partial<LinkLook> =>
    Object.fromEntries(PRESET_KEYS.map((key) => [key, (LINK_PRESETS[preset] as LinkLook)[key]]));
  const chosen = (preset: LinkPreset) =>
    PRESET_KEYS.every((key) => JSON.stringify(look[key]) === JSON.stringify(all(preset)[key]));
  const setKind = (next: Kind) =>
    onChange({
      background: {
        page: undefined,
        color: { kind: 'color' as const, color: '#f6f1e7' },
        gradient: { kind: 'gradient' as const, from: '#dff1ff', to: '#c9d4ff' },
        // Ohne Bild gilt weiterhin der bisherige Hintergrund.
        image: { kind: 'image' as const, image_media_id: '', dim: DIM },
      }[next],
    });
  const panel = (key: string, title: string, children: React.ReactNode, text?: string) => (
    <section className="panel" aria-labelledby={`${id}-${key}`}>
      <header>
        <h2 id={`${id}-${key}`}>{title}</h2>
        {text && <p className="sub">{text}</p>}
      </header>
      <div className="inner">{children}</div>
    </section>
  );
  const pictured = { avatar: true, banner: creator.cover, portrait: creator.avatar ?? creator.cover };
  const header = look.header ?? 'avatar';
  return (
    <div className="design-form link-look">
      {panel(
        'presets',
        t.presets,
        <div className="presets">
          {(Object.keys(LINK_PRESETS) as LinkPreset[]).map((preset) => {
            const { className, style } = linkLook(theme, all(preset) as LinkLook);
            return (
              <button
                key={preset}
                type="button"
                className="preset"
                aria-pressed={chosen(preset)}
                onClick={() => onChange(all(preset))}
              >
                <span className={className} style={style} aria-hidden="true">
                  <i />
                  <span className="link-row" />
                  <span className="link-row" />
                </span>
                {t.presetNames[preset]}
              </button>
            );
          })}
        </div>,
        t.presetsText,
      )}
      {panel(
        'background',
        t.background,
        <>
          <Choice bare title={t.background} options={t.backgrounds} value={kind} onChange={setKind} />
          {background?.kind === 'color' && (
            <fieldset>
              <legend>{t.backgroundColor}</legend>
              <ColorPicker
                value={background.color}
                colors={studio.looks.backgrounds}
                onChange={(color) => onChange({ background: { kind: 'color', color } })}
              />
            </fieldset>
          )}
          {background?.kind === 'gradient' && (
            <>
              {(['from', 'to'] as const).map((side) => (
                <fieldset key={side}>
                  <legend>{side === 'from' ? t.gradientFrom : t.gradientTo}</legend>
                  <ColorPicker
                    value={background[side]}
                    colors={studio.looks.backgrounds}
                    onChange={(color) => onChange({ background: { ...background, [side]: color } })}
                  />
                </fieldset>
              ))}
              <p className="err" role="alert">
                {!backgroundText(background) && t.unreadable}
              </p>
            </>
          )}
          {background?.kind === 'image' && (
            <>
              <BlockPicture
                image={background.image}
                onChange={(image) =>
                  onChange({
                    background: image ? { ...background, image, image_media_id: image.media_id } : undefined,
                  })
                }
              />
              {!background.image && <p className="sub">{t.imageMissing}</p>}
              {background.image && (
                <div className="field">
                  <label htmlFor={`${id}-dim`}>{t.dim}</label>
                  <input
                    id={`${id}-dim`}
                    type="range"
                    min={DIM_MIN}
                    max={DIM_MAX}
                    value={background.dim}
                    aria-valuetext={`${background.dim} %`}
                    aria-describedby={`${id}-dim-hint`}
                    onChange={({ target }) =>
                      onChange({ background: { ...background, dim: Number(target.value) } })
                    }
                  />
                  <p className="sub" id={`${id}-dim-hint`}>
                    {t.dimText}
                  </p>
                </div>
              )}
            </>
          )}
        </>,
      )}
      {panel(
        'buttons',
        t.buttons,
        <>
          <Choice
            title={t.style}
            options={Object.fromEntries(LINK_STYLES.map((key) => [key, t.styles[key]])) as typeof t.styles}
            value={look.style ?? 'card'}
            onChange={(style) => onChange({ style })}
          />
          <Choice
            title={t.shape}
            options={Object.fromEntries(LINK_SHAPES.map((key) => [key, t.shapes[key]])) as typeof t.shapes}
            value={look.shape ?? 'soft'}
            onChange={(shape) => onChange({ shape })}
          />
          <fieldset>
            <legend>{t.accent}</legend>
            <ColorPicker
              value={look.accent_color ?? theme.accent_color}
              onChange={(accent_color) => onChange({ accent_color })}
            />
          </fieldset>
        </>,
      )}
      {panel(
        'font',
        t.font,
        <div className="field">
          <select
            aria-labelledby={`${id}-font`}
            value={look.font ?? ''}
            onChange={({ target }) => onChange({ font: (target.value || undefined) as PageFont | undefined })}
          >
            <option value="">{t.fontPage}</option>
            {PAGE_FONTS.map((font) => (
              <option key={font} value={font}>
                {studio.looks.fonts[font].join(' · ')}
              </option>
            ))}
          </select>
        </div>,
      )}
      {panel(
        'head',
        t.head,
        <>
          <Choice
            bare
            title={t.head}
            options={Object.fromEntries(LINK_HEADERS.map((key) => [key, t.heads[key]])) as typeof t.heads}
            value={header}
            hint={pictured[header] ? undefined : t.headMissing}
            onChange={(value) => onChange({ header: value })}
          />
          <Field
            label={t.hub.intro}
            lines={3}
            maxLength={200}
            value={look.intro}
            hint={t.hub.profile}
            onChange={(intro) => onChange({ intro: intro || undefined })}
          />
          <Choice
            title={t.hub.layout}
            options={{ auto: t.hub.auto, list: t.hub.list }}
            value={look.directory ?? 'auto'}
            onChange={(value) => onChange({ directory: value === 'list' ? value : undefined })}
          />
          <Toggle
            title={t.hub.tools}
            text={t.hub.toolsText}
            checked={!look.hide_tools}
            onChange={(on) => onChange({ hide_tools: on ? undefined : true })}
          />
          <Toggle
            title={t.home}
            text={t.homeText}
            checked={!look.hide_home}
            onChange={(on) => onChange({ hide_home: on ? undefined : true })}
          />
        </>,
      )}
    </div>
  );
}
