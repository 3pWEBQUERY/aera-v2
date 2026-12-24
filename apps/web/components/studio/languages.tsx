'use client';
import { PAGE_LOCALES, TRANSLATION_MAX, type PageLocale } from '@aera/core/translation';
import Link from 'next/link';
import { useId, useState } from 'react';
import { api } from '@/lib/api';
import type { PageTranslation } from '@/lib/types';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAutosave } from '../use-autosave';
import { Saving } from './saving';
import { Shell } from './shell';
import { Toggle } from './toggle';

/** Ab dieser Länge braucht ein Text mehrere Zeilen. */
const LONG = 70;

/** Übersetzt die Texte der Seite in die zweite Sprache (S-8). */
export function Languages({ translation }: { translation: PageTranslation }) {
  const t = useMessages().studio.translation;
  const { act } = useArea();
  const id = useId();
  const { page_locale, locale } = translation;
  const [on, setOn] = useState(translation.is_published);
  const [texts, setTexts] = useState(translation.texts.map((item) => ({ ...item, text: item.text ?? '' })));
  const { status, later, settle } = useAutosave<{ on: boolean; texts: typeof texts }>((draft) =>
    api('PUT', '/creators/me/translation', {
      is_published: draft.on,
      texts: draft.texts.map(({ source, text }) => ({ source, text })),
    }),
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
    <Shell view="languages" actions={<Saving status={status} />}>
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
                    await settle();
                    await api('PATCH', '/creators/me', { locale: target.value as PageLocale });
                  }, t.pageSaved)
                }
              >
                {PAGE_LOCALES.map((key) => (
                  <option key={key} value={key}>
                    {t.names[key]}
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
            <Toggle
              title={t.show(t.names[locale])}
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
