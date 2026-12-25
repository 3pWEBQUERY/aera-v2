'use client';
import { useSyncExternalStore } from 'react';

const never = () => () => {};
/** Auf dem Server und beim ersten Zeichnen falsch, danach wahr. */
export const useHydrated = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
