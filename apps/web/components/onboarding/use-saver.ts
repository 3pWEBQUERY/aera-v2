'use client';
import { api } from '@/lib/api';
import type { Onboarding } from '@/lib/types';
import { useAutosave } from '../use-autosave';

/** Sichert den Entwurf eines Schrittes, ohne ihn abzuschliessen (ON-7). */
export function useSaver(onSaved: (step: number, data: Onboarding) => void) {
  const { later, ...saver } = useAutosave<{ step: number; body: object }>(
    async ({ step, body }, isLatest) => {
      const data = await api<Onboarding>('PUT', `/onboarding/steps/${step}?complete=false`, body);
      if (isLatest()) onSaved(step, data);
    },
  );
  return { ...saver, later: (step: number, body: object) => later({ step, body }) };
}
