import type { Magazine } from '@aera/core/fm';
import { notFound } from 'next/navigation';
import { Visit } from '@/components/visit';
import { Reader } from '@/components/fm/reader';
import { CheckoutProvider } from '@/components/checkout/context';
import { getUser, serverApi } from '@/lib/server';
import { stripeKey, webOrigin } from '@/lib/config';
import { checkoutSite } from '@/lib/site';
import { textParam, type SearchParams } from '@/lib/paths';
export const metadata = { title: 'Football Manager', robots: { index: false, follow: false } };
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string; slug: string }>;
  searchParams: SearchParams;
}) {
  const { handle, slug } = await params,
    query = await searchParams;
  if (![handle, slug].every((k) => /^[a-z0-9-]{2,60}$/.test(k))) notFound();
  const q = new URLSearchParams({ handle, slug });
  const section = textParam(query.section);
  const detail = textParam(query.detail);
  if (
    section &&
    [
      'season',
      'world',
      'honours',
      'journey',
      'club',
      'sponsors',
      'community',
      'board',
      'market',
      'lineup',
      'squad',
      'datacenter',
      'development',
    ].includes(section)
  )
    q.set('history', section);
  if (section && ['atlas', 'playerIndex', 'yearbook'].includes(section)) q.set('history', 'journey');
  if (section === 'quiz' || section === 'manager') q.set('history', 'community');
  if (section === 'profiles' && detail && /^[a-zA-Z0-9._-]{1,64}$/.test(detail)) {
    q.set('history', 'profiles');
    q.set('player', detail);
  }
  for (const k of [
    'stand',
    'vs',
    'episode',
    'share',
    'preview',
    'draft',
    'season',
    ...(textParam(query.section) === 'archive' ? ['q'] : []),
  ]) {
    const v = textParam(query[k]);
    if (!v) continue;
    if (
      (['draft', 'stand', 'vs'].includes(k) && !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v)) ||
      (k === 'episode' && !/^[1-9]\d{0,5}$/.test(v)) ||
      (k === 'preview' && !['guest', 'fan', 'member'].includes(v)) ||
      v.length > 100
    )
      notFound();
    q.set(k, v);
  }
  if (q.has('preview') && q.has('draft') && textParam(query.proof) === 'portraits')
    q.set('proof', 'portraits');
  const view = await serverApi<Magazine>('/fm/read?' + q, 'null');
  if (!view) notFound();
  const user = await getUser();
  return (
    <CheckoutProvider
      creator={view.creator}
      stripeKey={q.has('preview') ? null : stripeKey()}
      origin={webOrigin()}
      elsewhere={await checkoutSite(handle)}
    >
      {!view.retained && !q.has('share') && !q.has('preview') && (
        <Visit handle={handle} page="football" book={view.book.id} />
      )}
      <Reader
        v={view}
        origin={webOrigin()}
        signed={!!user && !user.mfa_required && !q.has('preview')}
        account={
          user && !user.mfa_required && !q.has('preview') && !q.has('share') && !view.retained
            ? user.id
            : undefined
        }
        preview={q.get('preview') ?? ''}
      />
    </CheckoutProvider>
  );
}
