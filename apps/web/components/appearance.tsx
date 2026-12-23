'use client';
import { PAGE_LAYOUTS, type PageLayout } from '@aera/core/page';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { ColorMode } from '@/lib/types';
import { useMessages } from './i18n';
import { Looks } from './looks';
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
        <Looks
          title={t.colors}
          hint={t.colorsHint}
          options={MODES.map((value) => [value, t.modes[value]] as const)}
          value={chosen.mode}
          onChange={(value) =>
            choose({ ...chosen, mode: value }, () => api('PATCH', '/me', { color_mode: value }))
          }
        />
        {!layout && error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
      </div>
      {chosen.layout && (
        <div className="inner">
          <Looks
            title={t.layout}
            hint={t.layoutHint}
            options={PAGE_LAYOUTS.map((value) => [value, t.layouts[value][0]!, t.layouts[value][1]] as const)}
            value={chosen.layout}
            onChange={(value) =>
              choose({ ...chosen, layout: value }, () =>
                api('PATCH', '/creators/me/theme', { layout: value }),
              )
            }
          />
          <p className="err" role="alert">
            {error}
          </p>
        </div>
      )}
    </>
  );
}
