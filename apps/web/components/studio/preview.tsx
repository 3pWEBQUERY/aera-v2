'use client';
import { useId } from 'react';
import { useMessages } from '../i18n';
import type { SiteLinks } from '../site';

/** Links der Vorschau führen nirgends hin. */
export const NOWHERE: SiteLinks = {
  home: '#',
  post: () => '#',
  product: () => '#',
  bundle: () => '#',
  course: () => '#',
  learn: () => '#',
  delivery: () => '#',
  message: '#',
  request: () => '#',
  call: () => '#',
  group: () => '#',
  list: () => '#',
  follow: null,
  signIn: () => null,
  older: null,
};

/** Rahmen für die echte Seite als Vorschau: scrollbar, aber nicht bedienbar. */
export function Preview({ tools, children }: { tools?: React.ReactNode; children: React.ReactNode }) {
  const t = useMessages().studio.looks;
  const id = useId();
  return (
    <section className="design-view" aria-labelledby={id}>
      <div className="between">
        <h2 id={id}>{t.preview}</h2>
        {tools}
      </div>
      <div className="design-page" tabIndex={0} role="region" aria-labelledby={id}>
        <div inert>{children}</div>
      </div>
    </section>
  );
}
