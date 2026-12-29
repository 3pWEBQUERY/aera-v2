'use client';
import { PAGE_LOCALES, TRANSLATION_MAX, type PageLocale } from '@aera/core/translation';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useId, useState } from 'react';
import { api } from '@/lib/api';
import { autosaveApi } from '@/lib/autosave';
import type { PageTranslation } from '@/lib/types';
import { useArea } from '../area/area';
import { useLocale, useMessages } from '../i18n';
import { useHydrated } from '../use-hydrated';
import { Icon } from '../icons';
import { useAreaAutosave } from '../use-autosave';
import { Saving } from './saving';
import { Shell } from './shell';
import { Toggle } from './toggle';

/** Ab dieser Länge braucht ein Text mehrere Zeilen. */
const LONG = 70;

/** Übersetzt die Texte der Seite in die gewählte Sprache (S-8). */
export function Languages({ translation }: { translation: PageTranslation }) {
  const t = useMessages().studio.translation;
  const { act, data } = useArea();
  const router = useRouter();
  const names = new Intl.DisplayNames(useLocale(), { type: 'language' });
  const id = useId();
  const ready = useHydrated();
  const { page_locale, locale } = translation;
  const [on, setOn] = useState(translation.is_published);
  const [texts, setTexts] = useState(translation.texts.map((item) => ({ ...item, text: item.text ?? '' })));
  const version = (saved: PageTranslation) =>
    JSON.stringify([
      saved.page_locale,
      saved.is_published,
      saved.texts.map(({ source, text }) => [source, text]),
    ]);
  const { status, later, settle, recovery } = useAreaAutosave<{ on: boolean; texts: typeof texts }>(
    data,
    'translation:' + locale,
    {
      version: version(translation),
      check: async () =>
        version(await autosaveApi<PageTranslation>('GET', '/creators/me/translation?locale=' + locale)),
      send: async (draft) =>
        version(
          await autosaveApi<PageTranslation>(
            'PUT',
            '/creators/me/translation',
            {
              locale,
              is_published: draft.on,
              texts: draft.texts.map(({ source, text }) => ({ source, text })),
            },
            { 'x-workspace': data.creator.id },
          ),
        ),
    },
  );
  const change = (next: { on?: boolean; texts?: typeof texts }) => {
    const draft = { on, texts, ...next };
    setOn(draft.on);
    setTexts(draft.texts);
    later(draft);
  };
  const done = texts.filter(({ text }) => text.trim()).length;
  const groups = [...new Set(texts.map(({ group }) => group))];

  return (
    <Shell
      view="languages"
      actions={
        <>
          <Saving status={status} />
          {recovery}
        </>
      }
    >
      <div className="settings">
        <section className="panel" aria-labelledby={`${id}-page`}>
          <header>
            <h2 id={`${id}-page`}>{t.page}</h2>
            <p className="sub">{t.pageHint}</p>
          </header>
          <div className="inner">
            <div className="field">
              <select
                aria-labelledby={`${id}-page`}
                value={page_locale}
                onChange={({ target }) =>
                  act(async () => {
                    const next = target.value as PageLocale;
                    await settle();
                    await api('PATCH', '/creators/me', { locale: next });
                  }, t.pageSaved)
                }
              >
                {PAGE_LOCALES.map((key) => (
                  <option key={key} value={key}>
                    {names.of(key)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>
        <section className="panel" aria-labelledby={`${id}-other`}>
          <header>
            <h2 id={`${id}-other`}>{t.other}</h2>
            <p className="sub">{t.progress(done, texts.length)}</p>
          </header>
          <div className="inner">
            <div className="field">
              <select
                aria-labelledby={`${id}-other`}
                value={locale}
                onChange={async ({ target }) => {
                  const next = target.value;
                  try {
                    await settle();
                  } catch {
                    return;
                  }
                  router.replace(`/studio/sprachen?ziel=${next}`, { scroll: false });
                }}
              >
                {PAGE_LOCALES.filter((key) => key !== page_locale).map((key) => (
                  <option key={key} value={key}>
                    {names.of(key)}
                  </option>
                ))}
              </select>
            </div>
            <Toggle
              title={t.show(names.of(locale)!)}
              text={t.showText}
              checked={on}
              onChange={(value) => change({ on: value })}
            />
            <p>
              <Link
                className="btn small"
                href={`/seite/ansicht?sprache=${locale}`}
                onNavigate={() => settle()}
              >
                <Icon name="eye" size={16} />
                {t.preview}
              </Link>
            </p>
          </div>
        </section>
        {groups.map((group) => (
          <section key={group} className="panel" aria-labelledby={`${id}-${group}`}>
            <header>
              <h2 id={`${id}-${group}`}>{t.groups[group]}</h2>
            </header>
            <div className="inner translate">
              {texts.map((item, i) => {
                if (item.group !== group) return null;
                const field = {
                  id: `${id}-${i}`,
                  lang: locale,
                  disabled: !ready,
                  value: item.text,
                  maxLength: TRANSLATION_MAX,
                  onChange: ({ target }: { target: { value: string } }) =>
                    change({ texts: texts.map((x, k) => (k === i ? { ...x, text: target.value } : x)) }),
                };
                const long = item.source.length > LONG || item.source.includes('\n');
                return (
                  <div className="field" key={item.source}>
                    <label htmlFor={field.id} lang={page_locale}>
                      {item.source}
                    </label>
                    {long ? (
                      <textarea {...field} rows={Math.min(8, Math.ceil(item.source.length / LONG) + 1)} />
                    ) : (
                      <input {...field} />
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
        {texts.length ? (
          <p className="sub">{t.changed}</p>
        ) : (
          <div className="blank">
            <Icon name="globe" size={26} />
            <span>
              <strong>{t.empty}</strong>
              <small>{t.emptyText}</small>
            </span>
          </div>
        )}
      </div>
    </Shell>
  );
}
