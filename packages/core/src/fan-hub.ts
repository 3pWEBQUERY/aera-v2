import type { Stage } from './shop';

type Entry = { id: string; creator: string; title: string };

/** Kompakte, persönliche Vorschau. Keine Adressen, Notizen, Zugangsschlüssel oder Zahlungsdaten. */
export interface FanHub<Time = string> {
  courses: (Entry & { lessons: number; done: number })[];
  exclusive: (Entry & { handle: string; slug: string; published_at: Time })[];
  appointments: (Entry & { kind: 'call' | 'group'; starts_at: Time })[];
  announcements: (Entry & { handle: string; slug: string; date: string })[];
  live: (Entry & { url: string; started_at: Time })[];
  orders: (Entry & { status: Stage; pickup: boolean; created_at: Time; before: string | null })[];
  memberships: (Entry & { handle: string; benefits: string[]; ends_at: Time | null })[];
  pass: { saved: number; rewards: number };
}
