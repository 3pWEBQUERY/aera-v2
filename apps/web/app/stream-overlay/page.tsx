import type { Metadata } from 'next';
import { OverlaySource } from '@/components/alerts/overlay-source';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).stream.overlays, robots: { index: false }, referrer: 'no-referrer' };
}

/** Browser-Quelle für OBS und Streamlabs. Das Token steht hinter dem Rautezeichen. */
export default function Page() {
  return <OverlaySource />;
}
