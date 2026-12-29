'use client';
import { autosaveApi, draftKey } from '@/lib/autosave';
import type { Onboarding, User } from '@/lib/types';
import { useAutosave } from '../use-autosave';

/** Schritt 1 mit dem Geburtsdatum und die Anfrage an die Eltern bleiben ausserhalb des Entwurfs. */
function version(step: number, data: Onboarding) {
  const values = [
    null,
    null,
    [data.creator_types, data.blueprint],
    data.features,
    [data.avatar?.media_id, data.cover?.media_id, data.accent_color],
    data.offer,
  ];
  return JSON.stringify([data.completed, data.step, values[step]]);
}

/** Sichert den Entwurf eines Schrittes, ohne ihn abzuschliessen (ON-7). */
export function useSaver(
  user: string,
  step: number,
  initial: Onboarding,
  onSaved: (step: number, data: Onboarding) => void,
) {
  const saver = useAutosave<object>({
    key: draftKey(user, 'onboarding', String(step)),
    stage: 'onboarding',
    version: version(step, initial),
    check: async () => version(step, await autosaveApi<Onboarding>('GET', '/onboarding')),
    send: async (body, _, isLatest) => {
      if (step < 2 || (await autosaveApi<User>('GET', '/me')).id !== user)
        throw new Error('workspace_changed');
      const data = await autosaveApi<Onboarding>('PUT', `/onboarding/steps/${step}?complete=false`, body);
      if (isLatest()) onSaved(step, data);
      return version(step, data);
    },
  });
  return { ...saver, adopt: (data: Onboarding) => saver.adopt(version(step, data)) };
}
