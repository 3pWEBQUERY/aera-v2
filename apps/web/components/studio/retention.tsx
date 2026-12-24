'use client';
import type { WelcomeFlow as Flow } from '@/lib/types';
import { useArea } from '../area/area';
import { FeatureOff } from './feature-off';
import { Shell } from './shell';
import { Welcome } from './welcome';

/** Mitglieder halten (B-4 bis B-8). */
export function Retention({ welcome }: { welcome: Flow }) {
  const { data } = useArea();
  const inbox = data.features.some((f) => f.key === 'inbox' && f.enabled);
  return <Shell view="keep">{inbox ? <Welcome first={welcome} /> : <FeatureOff feature="inbox" />}</Shell>;
}
