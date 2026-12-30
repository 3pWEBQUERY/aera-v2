import { useState, type ReactNode } from 'react';
import { validSlug, website, type EditorState, type Website } from '@aera/core/website';
import type { AreaData } from '@/lib/area';
import { Dialog } from '../dialog';
import { useLocale } from '../i18n';
import { Icon } from '../icons';
import { Choice, Field, Toggle } from './fields';
import {
  findSocial,
  nextSocialSlug,
  redundantLists,
  socialDraft,
  socialIds,
  socialStyles,
  type SocialChoice,
} from './social-editor-model';
import { editorLabels } from './social-editor-text';
import styles from './social-editor.module.css';

type Draft = ReturnType<typeof socialDraft>;

export function SocialTemplate({
  site,
  data,
  state,
  close,
  apply,
  preview,
}: {
  site: Website;
  data: AreaData;
  state: EditorState;
  close: () => void;
  apply: (draft: Draft) => void;
  preview: (draft: Draft) => ReactNode;
}) {
  const t = editorLabels(useLocale());
  const previous = findSocial(site);
  const [ids] = useState(socialIds);
  const [choice, setChoice] = useState<SocialChoice>(() => ({
    variant: previous?.profile.variant ?? 'gallery',
    newPage: false,
    name: t('profile'),
    slug: nextSocialSlug(site),
    keepDesign: !!(state.live || state.draft || previous),
    hideLists: true,
  }));
  const update = (patch: Partial<SocialChoice>) => setChoice({ ...choice, ...patch });
  const draft = socialDraft(site, data, state, ids, choice);
  const hideable = redundantLists(site);
  const invalid =
    choice.newPage && (site.pages.length >= 32 || site.nav.length >= 32)
      ? t('full')
      : choice.newPage && (!validSlug(choice.slug) || site.pages.some((p) => p.slug === choice.slug))
        ? t('invalidSlug')
        : (choice.newPage && !choice.name.trim()) || !website.safeParse(draft.site).success
          ? t('limit')
          : null;
  return (
    <Dialog title={t('profile')} onClose={close} style={{ width: 'min(1160px, 96vw)', maxWidth: '96vw' }}>
      <div className={styles.wizard}>
        <div className="we-stack">
          <div className={styles.variants} role="group" aria-label={t('variants')}>
            {(['gallery', 'feed', 'club'] as const).map((variant) => {
              const palette = socialStyles[variant];
              return (
                <button
                  key={variant}
                  aria-pressed={choice.variant === variant}
                  onClick={() => update({ variant })}
                >
                  <span className={styles.swatch} style={{ background: palette.bg, color: palette.color }}>
                    <Icon
                      name={variant === 'gallery' ? 'collections' : variant === 'feed' ? 'posts' : 'comment'}
                      size={22}
                    />
                  </span>
                  <span className="we-fill">
                    <strong>{t(variant)}</strong>
                    <small>{t(`${variant}Hint`)}</small>
                  </span>
                  {choice.variant === variant && <Icon name="ok" size={16} />}
                </button>
              );
            })}
          </div>
          {previous ? (
            <small>
              {previous.page.name} · {t('existingHint')}
            </small>
          ) : (
            <>
              <Choice
                label={t('place')}
                value={choice.newPage ? 'subpage' : 'home'}
                options={{ home: t('home'), subpage: t('subpage') }}
                on={(value) =>
                  update({
                    newPage: value === 'subpage',
                    keepDesign: value === 'subpage' || choice.keepDesign,
                  })
                }
              />
              {choice.newPage ? (
                <>
                  <Field label={t('name')} value={choice.name} on={(name) => update({ name })} />
                  <Field label={t('slug')} value={choice.slug} max={60} on={(slug) => update({ slug })} />
                  <small>{t('subHint')}</small>
                </>
              ) : (
                <>
                  <small>{t('homeHint')}</small>
                  {hideable.length > 0 && (
                    <Toggle
                      label={t('hideLists') + ' (' + hideable.length + ')'}
                      value={choice.hideLists}
                      on={(hideLists) => update({ hideLists })}
                    />
                  )}
                </>
              )}
            </>
          )}
          <Toggle label={t('keep')} value={choice.keepDesign} on={(keepDesign) => update({ keepDesign })} />
          {!choice.keepDesign && <small>{t('brandHint')}</small>}
          {invalid && <small role="alert">{invalid}</small>}
        </div>
        <div className={styles.sample} role="region" aria-label={t('preview')} tabIndex={0}>
          <div inert>{preview(draft)}</div>
        </div>
      </div>
      <div className={styles.actions}>
        <button className="btn" onClick={close}>
          {t('cancel')}
        </button>
        <button className="btn primary" disabled={!!invalid} onClick={() => apply(draft)}>
          {t('apply')}
        </button>
      </div>
    </Dialog>
  );
}
