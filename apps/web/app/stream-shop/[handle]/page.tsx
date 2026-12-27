import { Overlay } from '@/components/episodes/signal';
export const metadata = {
  title: 'Live Shopping · OBS',
  robots: { index: false },
  referrer: 'no-referrer' as const,
};
export default async function Page({ params }: { params: Promise<{ handle: string }> }) {
  return <Overlay handle={(await params).handle} />;
}
