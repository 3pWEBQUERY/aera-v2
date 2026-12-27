import { CommunityOverlay } from '@/components/episodes/community-panel';
import { Overlay } from '@/components/episodes/signal';
export const metadata = {
  title: 'Ovateo Live · OBS',
  robots: { index: false },
  referrer: 'no-referrer' as const,
};
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ view?: string; lang?: string; theme?: string }>;
}) {
  const [{ handle }, { view, lang, theme }] = await Promise.all([params, searchParams]);
  return view === 'community' ? (
    <CommunityOverlay handle={handle} de={lang !== 'en'} light={theme === 'light'} />
  ) : (
    <Overlay handle={handle} />
  );
}
