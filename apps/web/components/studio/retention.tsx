'use client';
import type { RetentionOffers, WelcomeFlow as Flow, WinBackStep } from '@/lib/types';
import { useArea } from '../area/area';
import { AnnualOffer } from './annual-offer';
import { FeatureOff } from './feature-off';
import { Shell } from './shell';
import { Welcome } from './welcome';
import { WinBack } from './win-back';

/** Mitglieder halten (B-4 bis B-8). */
export function Retention({
  welcome,
  offers,
  winBack,
}: {
  welcome: Flow;
  offers: RetentionOffers;
  winBack: WinBackStep[];
}) {
  const { data } = useArea();
  const inbox = data.features.some((f) => f.key === 'inbox' && f.enabled);
  return (
    <Shell view="keep">
      {inbox ? <Welcome first={welcome} /> : <FeatureOff feature="inbox" />}
      <AnnualOffer first={offers} />
      <WinBack first={winBack} />
    </Shell>
  );
}
