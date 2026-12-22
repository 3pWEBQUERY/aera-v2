'use client';
import { PAGE_LAYOUTS, type PageLayout } from '@aera/core/page';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { ColorMode } from '@/lib/types';
import { useMessages } from './i18n';
import { useAction } from './use-action';

const MODES = ['auto', 'light', 'dark'] as const satisfies ColorMode[];

/** Farben der Oberfläche und Ansicht der eigenen Seite. Jede Wahl gilt sofort. */
export function Appearance({
  mode,
  layout,
  onDone,
}: {
  mode: ColorMode;
  /** null, solange es keine fertig eingerichtete Seite gibt. */
  layout: PageLayout | null;
  onDone: (text: string) => void;
}) {
  const t = useMessages().account;
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [chosen, setChosen] = useState({ mode, layout });

  function choose(next: typeof chosen, save: () => Promise<unknown>) {
    if (pending) return;
    const before = chosen;
    const show = (choice: typeof chosen) => {
      setChosen(choice);
      document.documentElement.dataset.theme = choice.mode;
    };
    show(next);
    void run('save', async () => {
      try {
        await save();
      } catch (err) {
        show(before);
        throw err;
      }
      router.refresh();
      onDone(t.saved);
    });
  }

  return (
    <>
      <div className="inner">
        <fieldset aria-describedby="colors-hint">
          <legend>{t.colors}</legend>
          <p className="sub" id="colors-hint">
            {t.colorsHint}
          </p>
          <div className="looks three">
            {MODES.map((value) => (
              <label className="look" key={value}>
                <span className={`mini mini-${value}`} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="look-name">
                  <input
                    type="radio"
                    name="color-mode"
                    checked={chosen.mode === value}
                    onChange={() =>
                      choose({ ...chosen, mode: value }, () => api('PATCH', '/me', { color_mode: value }))
                    }
                  />
                  <strong>{t.modes[value]}</strong>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {!layout && error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
      </div>
      {layout && (
        <div className="inner">
          <fieldset aria-describedby="layout-hint">
            <legend>{t.layout}</legend>
            <p className="sub" id="layout-hint">
              {t.layoutHint}
            </p>
            <div className="looks">
              {PAGE_LAYOUTS.map((value) => (
                <label className="look" key={value}>
                  <span className={`mini mini-${value}`} aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="look-name">
                    <input
                      type="radio"
                      name="page-layout"
                      checked={chosen.layout === value}
                      aria-describedby={`layout-${value}`}
                      onChange={() =>
                        choose({ ...chosen, layout: value }, () =>
                          api('PATCH', '/creators/me/theme', { layout: value }),
                        )
                      }
                    />
                    <strong>{t.layouts[value][0]}</strong>
                  </span>
                  <small id={`layout-${value}`}>{t.layouts[value][1]}</small>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="err" role="alert">
            {error}
          </p>
        </div>
      )}
    </>
  );
}
