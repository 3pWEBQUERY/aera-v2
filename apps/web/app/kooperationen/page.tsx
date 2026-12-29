import { cookies } from 'next/headers';
import { sponsorPlan, type SponsorPlan, type PlanSnapshot } from '@aera/core/market';
import { planText, type PackageResult } from '@aera/core/ecosystem';
import { marketLink } from '@/components/ecosystem/campaign';
import { SponsorPlanEditor } from '@/components/ecosystem/sponsor-plan';
import { campaignInputs, readDraft } from '@/lib/sponsoring';
import { notFound } from 'next/navigation';
import { brandUrl, deskQuery, type Workspace, type CampaignDetail } from '@aera/core/market';
import { sponsoringUrl } from '@aera/core/page';
import { FanShell } from '@/components/fan-shell';
import { Partnerships } from '@/components/ecosystem/partnerships';
import { desk } from '@/components/ecosystem/market-shared';
import { webOrigin } from '@/lib/config';
import { requireUser, getLocale, getMessages, marketActivity, serverApi } from '@/lib/server';
import type { SearchParams } from '@/lib/paths';

export const metadata = {
  title: 'Ovateo · Sponsoring Center 2.0',
  robots: { index: false, follow: false },
};
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const parse = deskQuery.safeParse({
    campaign: params.kampagne,
    thread: params.beitrag,
    page: params.seite,
    tab: params.tab,
  });
  if (!parse.success) notFound();
  const { campaign, thread, page, tab } = parse.data;
  const planning =
    !campaign && typeof params.planung === 'string' && /^(?:1|[a-f0-9-]{36})$/.test(params.planung)
      ? params.planung
      : null;
  const create = !campaign && !planning && params.neu === '1';
  const ticket =
    create && typeof params.entwurf === 'string' && /^[0-9a-f-]{36}$/.test(params.entwurf)
      ? params.entwurf
      : null;
  const url = new URL(desk, webOrigin());
  if (campaign) url.searchParams.set('kampagne', campaign);
  if (planning) url.searchParams.set('planung', planning);
  if (thread) url.searchParams.set('beitrag', thread);
  if (create) url.searchParams.set('neu', '1');
  if (ticket) url.searchParams.set('entwurf', ticket);
  if (tab !== 'brand') url.searchParams.set('tab', tab);
  if (page !== 1) url.searchParams.set('seite', String(page));
  const [user, lang, t] = await Promise.all([requireUser(desk + url.search), getLocale(), getMessages()]);
  let imported;
  if (ticket) {
    const [id, encoded] = ((await cookies()).get('ovateo-brief')?.value ?? '').split('.');
    if (ticket === id && encoded) {
      try {
        imported = campaignInputs(readDraft(JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))));
      } catch {
        /* Invalid or expired handoff. */
      }
    }
  }
  const snapshot = planning && !user.team ? await serverApi<PlanSnapshot>('/me/partnerships/plan') : null;
  let incoming: SponsorPlan | null = null;
  if (snapshot && planning !== '1') {
    const [id, encoded] = ((await cookies()).get('ovateo-plan')?.value ?? '').split('.');
    if (id === planning && encoded) {
      try {
        incoming = sponsorPlan.parse(JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')));
      } catch {
        /* An expired or invalid transfer never changes the account. */
      }
    }
  }
  const packages = (incoming ?? snapshot?.plan)?.packages ?? [];
  const catalogue = packages.length
    ? await serverApi<PackageResult>(
        '/sponsoring/packages?' + new URLSearchParams({ plan: planText(packages) }),
        'null',
        'public',
      )
    : null;
  const de = lang === 'de';
  const portal = sponsoringUrl(webOrigin());
  const path = '/me/partnerships?';
  const result =
    campaign && !user.team
      ? await serverApi<CampaignDetail>(path + 'campaign=' + campaign + (thread ? '&thread=' + thread : ''))
      : null;
  const list =
    !campaign && !create && !planning && !user.team
      ? await serverApi<Workspace>(path + 'tab=' + tab + '&page=' + page, 'null')
      : null;
  if (!user.team && !(result || list || create || snapshot)) notFound();
  return (
    <FanShell
      view="partnerships"
      title="Sponsoring Center 2.0"
      user={user}
      actions={
        <a className="btn small" href={brandUrl(portal).href}>
          {de ? 'Marktplatz' : 'Marketplace'} ↗
        </a>
      }
    >
      {user.team ? (
        <p>
          {de
            ? 'Wechsle aus dem Team in dein eigenes Konto, um Kooperationen zu verwalten.'
            : 'Switch from the team to your own account to manage partnerships.'}{' '}
          <a href="/studio">{de ? 'Zum Studio' : 'Open studio'} →</a>
        </p>
      ) : snapshot ? (
        <SponsorPlanEditor
          key={planning + '-' + snapshot.revision}
          snapshot={snapshot}
          incoming={incoming}
          expired={planning !== '1' && !incoming}
          items={catalogue?.items ?? []}
          catalogueUrl={marketLink('pakete').href}
          de={de}
        />
      ) : (
        <Partnerships
          imported={ticket ? (imported ?? null) : undefined}
          activity={await marketActivity()}
          de={de}
          types={t.onboarding.types}
          origin={webOrigin()}
          data={result}
          list={list}
          tab={tab}
          page={page}
          thread={thread}
        />
      )}
    </FanShell>
  );
}
