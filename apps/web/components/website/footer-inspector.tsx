import { contrast, MIN_CONTRAST, textOn } from '@aera/core/theme';
import { useLocale } from '../i18n';
import { editorLabels } from './social-editor-text';
import type { Website } from '@aera/core/website';
import { Choice, Field, Panel, Range, Toggle } from './fields';

export function FooterInspector({
  site,
  update,
  open,
}: {
  site: Website;
  update: (patch: Partial<Website>) => void;
  open?: boolean;
}) {
  const background = site.footerBackground ?? site.style.bg;
  const t = editorLabels(useLocale());
  const text = site.footerColor ?? site.style.ink;
  const title = site.footerTitleColor ?? text;
  const hasText = site.footerText?.trim() || site.foot.some((link) => !link.hidden);
  return (
    <Panel icon="page" title="Fusszeile" open={open}>
      <small>
        Deine Fusszeile erscheint über den Ovateo-Links. Eigene Links ergänzt du unter „Links → Fuss“.
      </small>
      <div className="we-item">
        <Field
          label="Titel der Fusszeile"
          value={site.footerTitle}
          placeholder="Optional"
          on={(footerTitle) => update({ footerTitle })}
        />
        <Range
          label="Titelgrösse in px"
          n={site.footerTitleSize ?? 24}
          min={14}
          max={80}
          on={(footerTitleSize) => update({ footerTitleSize })}
        />
        <Field
          label="Titelfarbe"
          type="color"
          value={title}
          on={(footerTitleColor) => update({ footerTitleColor })}
        />
        {site.footerTitle?.trim() && contrast(title, background) < MIN_CONTRAST && (
          <>
            <small role="alert">{t('contrast')}</small>
            <button onClick={() => update({ footerTitleColor: textOn(background) })}>{t('readable')}</button>
          </>
        )}
      </div>
      <Field
        label="Text der Fusszeile"
        value={site.footerText}
        multi
        placeholder="Optional"
        on={(footerText) => update({ footerText })}
      />
      <Range
        label="Textgrösse in px"
        n={site.footerTextSize ?? Math.round((16 * (site.style.size ?? 100)) / 100)}
        min={12}
        max={32}
        on={(footerTextSize) => update({ footerTextSize })}
      />
      <div className="we-row">
        <Field label="Textfarbe" type="color" value={text} on={(footerColor) => update({ footerColor })} />
        <Field
          label="Hintergrund"
          type="color"
          value={background}
          on={(footerBackground) => update({ footerBackground })}
        />
      </div>
      {hasText && contrast(text, background) < MIN_CONTRAST && (
        <>
          <small role="alert">Bitte erhöhe den Kontrast zwischen Text und Hintergrund.</small>
          <button onClick={() => update({ footerColor: textOn(background) })}>{t('readable')}</button>
        </>
      )}
      <Choice
        label="Ausrichtung"
        value={site.footerAlign ?? 'auto'}
        options={{ auto: 'Vorlage', left: 'Links', center: 'Zentriert', right: 'Rechts' }}
        on={(align) => update({ footerAlign: align === 'auto' ? undefined : align })}
      />
      <Range
        label="Innenabstand in px"
        n={site.footerPad ?? 20}
        min={0}
        max={100}
        on={(footerPad) => update({ footerPad })}
      />
      <Toggle
        label="Trennlinie anzeigen"
        value={site.footerDivider ?? site.style.sectionDivider ?? false}
        on={(footerDivider) => update({ footerDivider })}
      />
      <button
        type="button"
        className="btn small"
        onClick={() =>
          update({
            footerTitleSize: undefined,
            footerTitleColor: undefined,
            footerTextSize: undefined,
            footerColor: undefined,
            footerBackground: undefined,
            footerAlign: undefined,
            footerPad: undefined,
            footerDivider: undefined,
          })
        }
      >
        Gestaltung zurücksetzen
      </button>
    </Panel>
  );
}
