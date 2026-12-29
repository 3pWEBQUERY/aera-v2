import 'server-only';
import type { MemberFilter } from '@aera/core/members';
import { addDays, fromLocal } from '@aera/core/time';
import { redirect } from 'next/navigation';
import { optionalApi, serverApi } from './server';
import type {
  AnalyticsSummary,
  ForumAnalytics,
  Balance,
  BankPayout,
  Cohort,
  Broadcast,
  CreatorPlan,
  Export,
  Member,
  MemberDetail,
  Page,
  PlanOffer,
  Call,
  CallSettings,
  GroupSeat,
  GroupSession,
  CallType,
  RequestType,
  WishRequest,
  PostDraft,
  PostStats,
  Segment,
  Statement,
  StudioActivity,
  StudioComment,
  StudioOverview,
  StudioPayment,
  Team,
} from './types';

export async function loadPosts(query: Record<string, string | undefined>): Promise<Page<PostDraft>> {
  const given = Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1]));
  return (await serverApi<Page<PostDraft>>(`/posts?${new URLSearchParams(given)}`)) ?? redirect('/anmelden');
}

/** Alle Beiträge einer Auswahl, über mehrere Seiten der Liste hinweg. */
async function loadAll(query: Record<string, string>) {
  const items: PostDraft[] = [];
  let cursor: string | undefined;
  do {
    const page = await loadPosts({ ...query, limit: '100', cursor });
    items.push(...page.items);
    cursor = page.next_cursor ?? undefined;
  } while (cursor);
  return items;
}

export const timeOf = (post: PostDraft) => post.published_at ?? post.publish_at ?? '';

/** Alles, was sich in eine Sammlung legen lässt. */
export const loadAllPosts = () => loadAll({});

/** Geplante Beiträge, der nächste zuerst. */
export const loadScheduled = async () =>
  (await loadAll({ status: 'scheduled' })).sort((a, b) => timeOf(a).localeCompare(timeOf(b)));

/** Was an diesen Tagen erschienen oder geplant ist, nach Zeit geordnet. */
export const loadDays = async (days: string[], zone: string) =>
  (
    await loadAll({
      from: fromLocal(days[0]!, '00:00', zone).toISOString(),
      to: fromLocal(addDays(days.at(-1)!, 1), '00:00', zone).toISOString(),
    })
  ).sort((a, b) => timeOf(a).localeCompare(timeOf(b)));

export const loadOverview = async (days: number) =>
  optionalApi<StudioOverview>(`/studio/overview?days=${days}`);
export const loadRecentActivity = (limit: number) =>
  optionalApi<Page<StudioActivity>>(`/studio/activity?limit=${limit}`);
export const loadActivity = async (limit: number, cursor?: string) =>
  (await serverApi<Page<StudioActivity>>(
    `/studio/activity?${new URLSearchParams({ limit: String(limit), ...(cursor && { cursor }) })}`,
  )) ?? redirect('/anmelden');

export async function loadMembers(filter: MemberFilter, cursor?: string): Promise<Page<Member>> {
  const given = Object.entries({ ...filter, cursor }).flatMap(([key, value]) =>
    value ? [[key, String(value)]] : [],
  );
  return (await serverApi<Page<Member>>(`/members?${new URLSearchParams(given)}`)) ?? redirect('/anmelden');
}
export const loadMember = async (id: string) =>
  (await serverApi<MemberDetail>(`/members/${encodeURIComponent(id)}`)) ?? redirect('/anmelden');
export const loadSegments = async () =>
  ((await serverApi<Page<Segment>>('/segments?limit=100')) ?? redirect('/anmelden')).items;

export const loadBroadcasts = async (cursor?: string) =>
  (await serverApi<Page<Broadcast>>(`/broadcasts?${new URLSearchParams(cursor ? { cursor } : {})}`)) ??
  redirect('/anmelden');
export const loadBroadcast = async (id: string) =>
  (await serverApi<Broadcast>(`/broadcasts/${encodeURIComponent(id)}`)) ?? redirect('/anmelden');

export const loadCalls = async (state: 'open' | 'done', cursor?: string) =>
  (await serverApi<Page<Call>>(
    `/bookings?${new URLSearchParams({ as: 'creator', state, ...(cursor && { cursor }) })}`,
  )) ?? redirect('/anmelden');
export const loadCall = async (id: string) =>
  (await serverApi<Call>(`/bookings/${encodeURIComponent(id)}`)) ?? redirect('/anmelden');
export const loadCallTypes = async () =>
  ((await serverApi<{ items: CallType[] }>('/booking-types')) ?? redirect('/anmelden')).items;
export const loadCallSettings = async () =>
  (await serverApi<CallSettings>('/booking-settings')) ?? redirect('/anmelden');

export const loadSessions = async (state: 'open' | 'done', cursor?: string) =>
  (await serverApi<Page<GroupSession>>(
    `/group-sessions?${new URLSearchParams({ as: 'creator', state, ...(cursor && { cursor }) })}`,
  )) ?? redirect('/anmelden');
export const loadSession = async (id: string) =>
  (await serverApi<GroupSession>(`/group-sessions/${encodeURIComponent(id)}`)) ?? redirect('/anmelden');
export const loadSeats = async (id: string) =>
  (
    (await serverApi<{ items: GroupSeat[] }>(`/group-sessions/${encodeURIComponent(id)}/seats`)) ??
    redirect('/anmelden')
  ).items;

export const loadRequests = async (state: 'open' | 'done', cursor?: string) =>
  (await serverApi<Page<WishRequest>>(
    `/requests?${new URLSearchParams({ as: 'creator', state, ...(cursor && { cursor }) })}`,
  )) ?? redirect('/anmelden');
export const loadRequest = async (id: string) =>
  (await serverApi<WishRequest>(`/requests/${encodeURIComponent(id)}`)) ?? redirect('/anmelden');
export const loadRequestTypes = async () =>
  ((await serverApi<{ items: RequestType[] }>('/request-types')) ?? redirect('/anmelden')).items;

export const loadBalance = async () => (await serverApi<Balance>('/balance')) ?? redirect('/anmelden');
export const loadPayouts = async () =>
  ((await serverApi<Page<BankPayout>>('/payouts?limit=10')) ?? redirect('/anmelden')).items;
export const loadStatements = async () =>
  ((await serverApi<Page<Statement>>('/statements?limit=100')) ?? redirect('/anmelden')).items;
export async function loadPayments(query: Record<string, string | undefined>): Promise<Page<StudioPayment>> {
  const given = Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1]));
  return (
    (await serverApi<Page<StudioPayment>>(`/payments?${new URLSearchParams(given)}`)) ?? redirect('/anmelden')
  );
}

export const loadForumAnalytics = async (from: string, to: string, forumId?: string) =>
  (await serverApi<ForumAnalytics>(
    `/analytics/forums?${new URLSearchParams({ from, to, ...(forumId && { forum_id: forumId }) })}`,
  )) ?? redirect('/anmelden');
export const loadAnalytics = async (from: string, to: string) =>
  (await serverApi<AnalyticsSummary>(`/analytics?from=${from}&to=${to}`)) ?? redirect('/anmelden');
export async function loadPostStats(id: string) {
  const path = `/posts/${encodeURIComponent(id)}`;
  const [post, stats] = await Promise.all([
    serverApi<PostDraft>(`${path}/draft`),
    serverApi<PostStats>(`${path}/stats`),
  ]);
  return post && stats ? { post, stats } : redirect('/anmelden');
}

export const loadCohorts = async () =>
  ((await serverApi<{ items: Cohort[] }>('/analytics/cohorts')) ?? redirect('/anmelden')).items;

export const loadPlan = async () =>
  (await serverApi<CreatorPlan>('/creators/me/plan')) ?? redirect('/anmelden');
export const loadPlanOffers = async () =>
  ((await serverApi<Page<PlanOffer>>('/plans')) ?? redirect('/anmelden')).items;

export const loadExports = async () =>
  ((await serverApi<Page<Export>>('/exports?limit=100')) ?? redirect('/anmelden')).items;

export const loadTeam = async () => (await serverApi<Team>('/team')) ?? redirect('/anmelden');

export async function loadComments(
  filter: 'all' | 'open' | 'hidden',
  cursor?: string,
): Promise<Page<StudioComment>> {
  const query = new URLSearchParams({ filter, limit: '25', ...(cursor && { cursor }) });
  return (await serverApi<Page<StudioComment>>(`/comments?${query}`)) ?? redirect('/anmelden');
}
