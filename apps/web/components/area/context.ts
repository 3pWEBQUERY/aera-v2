'use client';
import { createContext } from 'react';
import type { AreaData } from '@/lib/area';
import type { Task } from './area';

export interface Area {
  data: AreaData;
  open: (task: Task) => void;
  close: () => void;
  say: (text: string, undo?: () => void) => void;
  /** Lädt den Stand vom Server neu, nachdem sich etwas geändert hat. */
  refresh: () => void;
  /** Führt eine Änderung ohne eigenen Dialog aus und meldet, wie sie ausging. */
  act: (change: () => Promise<unknown>, done: string, undo?: () => Promise<unknown>) => Promise<void>;
}

export const AreaContext = createContext<Area | null>(null);
