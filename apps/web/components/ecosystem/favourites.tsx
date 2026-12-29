'use client';
import { useState, useSyncExternalStore } from 'react';
import { isHandle } from '@aera/core/onboarding';
import { sponsoringUrl } from '@aera/core/page';
import s from './ecosystem.module.css';
import p from './sponsoring.module.css';

const storage = 'ovateo.sponsoring.favourites.v1';
function subscribe(fn: () => void) {
  window.addEventListener('storage', fn);
  window.addEventListener(storage, fn);
  return () => {
    window.removeEventListener('storage', fn);
    window.removeEventListener(storage, fn);
  };
}
function read() {
  try {
    return localStorage.getItem(storage) ?? '';
  } catch {
    return '';
  }
}
function useSaved() {
  return useSyncExternalStore(subscribe, read, () => '')
    .split(',')
    .filter(isHandle);
}
export function Favourite({ handle, de }: { handle: string; de: boolean }) {
  const saved = useSaved();
  const [error, fail] = useState(false);
  const active = saved.includes(handle);
  return (
    <>
      <button
        className={p.flat}
        type="button"
        aria-pressed={active}
        onClick={() => {
          try {
            const next = active ? saved.filter((x) => x !== handle) : [...saved, handle];
            if (next.length) localStorage.setItem(storage, next.join(','));
            else localStorage.removeItem(storage);
            window.dispatchEvent(new Event(storage));
            fail(false);
          } catch {
            fail(true);
          }
        }}
      >
        {active ? (de ? 'Gemerkt' : 'Saved') : de ? 'Merken' : 'Save'}
        <span className={p.sr}> @{handle}</span>
      </button>
      {error && <small role="alert">{de ? 'Speicher nicht verfügbar.' : 'Storage unavailable.'}</small>}
    </>
  );
}
export function Favourites({ origin, de, home }: { origin: string; de: boolean; home: string }) {
  const saved = useSaved();
  if (!saved.length) return null;
  return (
    <details className={p.brief}>
      <summary>
        {de ? 'Merkliste' : 'Saved creators'} · {saved.length}
      </summary>
      <p>
        {de
          ? 'Nur in diesem Browser gespeichert. Verfügbarkeit und Preise siehst du im aktuellen Media-Kit.'
          : 'Saved in this browser only. Check the current media kit for availability and prices.'}
      </p>
      <ul className={s.rows}>
        {saved.map((handle) => {
          const target = new URL(sponsoringUrl(origin, handle));
          new URL(home).searchParams.forEach((value, key) => target.searchParams.set(key, value));
          return (
            <li key={handle}>
              <a href={target.href}>@{handle} ↗</a>
              <Favourite de={de} handle={handle} />
            </li>
          );
        })}
      </ul>
    </details>
  );
}
export function OpenSection({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <a
      href={'#' + id}
      onClick={() => {
        const section = document.getElementById(id);
        if (section instanceof HTMLDetailsElement) {
          section.open = true;
          section.querySelector('summary')?.focus();
        }
      }}
    >
      {children}
    </a>
  );
}
