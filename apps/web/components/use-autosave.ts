'use client';
import { createElement, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import { autosaveApi, createSaver, draftKey, type SaveOptions } from '@/lib/autosave';
import type { Creator, User } from '@/lib/types';
import { SaveRecovery } from './save-recovery';

export type { SaveStatus } from '@/lib/autosave';

const editors = new Map<() => Promise<void>, string>();

/** Die Freigabe gilt erst für den vom Server bestätigten Stand aller offenen Editoren. */
export async function settleEditors(creator: string) {
  await Promise.all([...editors].filter(([, id]) => id === creator).map(([save]) => save()));
}

/** Bindet auch die letzte Anfrage beim Verlassen der Ansicht noch an die ursprüngliche Seite. */
export function useAreaAutosave<T>(
  { user, creator }: { user: User; creator: Creator },
  document: string,
  options: Omit<SaveOptions<T>, 'key' | 'stage' | 'check'> & {
    check?: (current: Creator) => string | Promise<string>;
  },
) {
  const saver = useAutosave<T>({
    ...options,
    key: draftKey(user.id, creator.id, document),
    stage: creator.status,
    check: async (version) => {
      const current = await autosaveApi<Creator>('GET', '/creators/me');
      if (current.id !== creator.id || current.status !== creator.status) throw new Error('page_changed');
      return options.check ? options.check(current) : version;
    },
  });
  const { settle } = saver;
  useEffect(() => {
    editors.set(settle, creator.id);
    return () => {
      editors.delete(settle);
    };
  }, [settle, creator.id]);
  return saver;
}

/** Der Entwurf bleibt einschliesslich der laufenden Anfrage offen, bis der Server ihn bestätigt hat. */
export function useAutosave<T>(options: SaveOptions<T>) {
  const { key, temporary } = options;
  const saver = useMemo(() => createSaver<T>(key, temporary), [key, temporary]);
  useLayoutEffect(() => {
    saver.configure(options);
  });
  const state = useSyncExternalStore(saver.start, saver.snapshot, saver.snapshot);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (saver.dirty()) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    const retry = () => {
      if (saver.dirty() && saver.snapshot().status === 'error') void saver.settle().catch(() => {});
    };
    const changed = (event: StorageEvent) => {
      if (event.key === key) saver.changedElsewhere();
    };
    addEventListener('storage', changed);
    addEventListener('beforeunload', warn);
    addEventListener('online', retry);
    return () => {
      removeEventListener('storage', changed);
      removeEventListener('beforeunload', warn);
      removeEventListener('online', retry);
    };
  }, [saver, key]);
  return {
    status: state.status,
    later: saver.later,
    settle: saver.settle,
    adopt: saver.adopt,
    recovery: state.status === 'saved' ? null : createElement(SaveRecovery, { ...state, saver, key }),
  };
}
