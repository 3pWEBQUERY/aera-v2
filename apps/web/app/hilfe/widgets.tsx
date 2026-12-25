'use client';

import { useState, useEffect, useId } from 'react';
import { Icon } from '@/components/icons';
import { Brand } from '@/components/brand';
import { search, topics } from './inhalt';

export function HelpHeader({ home, origin }: { home: boolean; origin: string }) {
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
      <nav aria-label="Hilfecenter">
        <a href="/">Hilfecenter</a>
        <a href="/#themen">Themen</a>
        <a href="/#beliebt">Top-Artikel</a>
        <a href="#kontakt">Kontakt</a>
      </nav>
      <Brand />
      <div className="hc-account">
        <a className="hc-lookup" href="/suche" aria-label="Zur Suche">
          <Icon name="search" size={22} />
          <span>Suche</span>
        </a>
        <a className="hc-signin" href={origin + '/anmelden'}>
          Anmelden
        </a>
      </div>
    </header>
  );
}

export function HelpSearch({ initial = '' }: { initial?: string }) {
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
        aria-label="Hilfecenter durchsuchen"
        type="search"
        name="q"
        maxLength={120}
        placeholder="Nach einem Thema suchen"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        aria-controls={open && query.trim() ? id : undefined}
      />
      <button type="submit" aria-label="Suchen">
        <Icon name="forth" size={22} />
      </button>
      {open && query.trim() && (
        <div id={id} className="hc-suggestions">
          <span className="vh" role="status">
            {matches.length ? matches.length + ' Vorschläge' : 'Keine Treffer'}
          </span>
          {matches.map((a) => (
            <a key={a.slug} href={'/artikel/' + a.slug}>
              <Icon name="file" size={18} />
              {a.title}
            </a>
          ))}
          {matches.length === 0 && <p>Keine Treffer. Versuche ein anderes Stichwort.</p>}
        </div>
      )}
    </form>
  );
}

export function TopicGrid() {
  const [audience, setAudience] = useState<'Creator' | 'Mitglieder' | 'Konto'>('Creator');
  return (
    <section id="themen" aria-label="Hilfethemen">
      <div className="hc-choices">
        {(['Creator', 'Mitglieder', 'Konto'] as const).map((key) => (
          <button key={key} type="button" aria-pressed={key === audience} onClick={() => setAudience(key)}>
            {key === 'Konto' ? 'Mein Konto' : 'Für ' + key}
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
