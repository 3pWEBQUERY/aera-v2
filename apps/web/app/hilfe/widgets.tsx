'use client';

import { useState, useEffect, useId } from 'react';
import { Icon } from '@/components/icons';
import { Brand } from '@/components/brand';
import { helpContent } from './inhalt';
import { useMessages } from '@/components/i18n';

export function HelpHeader({ home, origin }: { home: boolean; origin: string }) {
  const { help: t, home: landing } = useMessages();
  const [solid, setSolid] = useState(!home);
  useEffect(() => {
    if (!home) return;
    const update = () => setSolid(window.scrollY > 64);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [home]);
  return (
    <header className={solid ? 'hc-header hc-solid' : 'hc-header'}>
      <nav aria-label={t.label}>
        <a href="/">{t.label}</a>
        <a href="/#themen">{t.topicsLabel}</a>
        <a href="/anleitungen">{t.guides.nav}</a>
        <a href="/#beliebt">{t.top}</a>
        <a href="#kontakt">{t.contact}</a>
      </nav>
      <Brand />
      <div className="hc-account">
        <a className="hc-lookup" href="/suche" aria-label={t.go}>
          <Icon name="search" size={22} />
          <span>{t.search}</span>
        </a>
        <a className="hc-signin" href={origin + '/anmelden'}>
          {landing.nav.signIn}
        </a>
      </div>
    </header>
  );
}

export function HelpSearch({ initial = '' }: { initial?: string }) {
  const t = useMessages().help;
  const { search } = helpContent(t);
  const [query, setQuery] = useState(initial);
  const [open, setOpen] = useState(false);
  const id = useId();
  const matches = open && query.trim() ? search(query).slice(0, 4) : [];
  return (
    <form
      className="hc-search"
      role="search"
      action="/suche"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.currentTarget.querySelector('input')?.focus();
          setOpen(false);
        }
      }}
    >
      <Icon name="search" size={24} />
      <input
        aria-label={t.find}
        type="search"
        name="q"
        maxLength={120}
        placeholder={t.placeholder}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        aria-controls={open && query.trim() ? id : undefined}
      />
      <button type="submit" aria-label={t.submit}>
        <Icon name="forth" size={22} />
      </button>
      {open && query.trim() && (
        <div id={id} className="hc-suggestions">
          <span className="vh" role="status">
            {matches.length ? matches.length + ' ' + t.suggestions : t.none}
          </span>
          {matches.map((a) => (
            <a key={a.slug} href={'/artikel/' + a.slug}>
              <Icon name={a.video ? 'play' : 'file'} size={18} />
              {a.title}
            </a>
          ))}
          {matches.length === 0 && <p>{t.nothing}</p>}
        </div>
      )}
    </form>
  );
}

export function TopicGrid() {
  const t = useMessages().help;
  const { topics } = helpContent(t);
  const [audience, setAudience] = useState<'Creator' | 'Mitglieder' | 'Konto'>('Creator');
  return (
    <section id="themen" aria-label={t.choices}>
      <div className="hc-choices">
        {(['Creator', 'Mitglieder', 'Konto'] as const).map((key) => (
          <button key={key} type="button" aria-pressed={key === audience} onClick={() => setAudience(key)}>
            {t.forWho[key]}
          </button>
        ))}
      </div>
      <div className="hc-grid">
        {topics
          .filter((t) => t.audience === audience)
          .map((t) => (
            <a key={t.slug} href={'/thema/' + t.slug}>
              <Icon name={t.icon} size={35} />
              <h2>{t.title}</h2>
            </a>
          ))}
      </div>
    </section>
  );
}
