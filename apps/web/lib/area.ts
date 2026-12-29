import 'server-only';
import { isLocale } from '@aera/core/translation';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { allowedLists, loadLists, viewLists, type AreaLists } from './area-lists';
import type { NoticePage } from './community';
import { helpOrigin } from './config';
import { unreadPath, hasUnread, type InboxPage } from './inbox';
import { optionalApi, requireUser, serverApi } from './server';
import { allowsStudioPath, may, mayOpen } from './team';
import type {
  Creator,
  FeatureState,
  GuardianStatus,
  Onboarding,
  Page,
  PayoutAccount,
  PublishState,
  SitePage,
  StudioHome,
  Theme,
  User,
} from './types';

/** Alles, was «Mein Bereich» zeigt. Nach jeder Änderung lädt die Seite diesen Stand neu. */
export interface AreaData extends AreaLists {
  helpUrl: string;
  football: boolean;
  user: User;
  creator: Creator;
  theme: Theme;
  guardian: GuardianStatus;
  state: PublishState;
  features: FeatureState[];
  page: SitePage;
  payout: PayoutAccount;
  /** Im Postfach liegt etwas Ungelesenes. */
  unread: boolean;
  /** Neue Mitteilungen an der Glocke. Ein Teammitglied hat hier keine, es sind die der Person. */
  notices: number;
  /** Nur bei veröffentlichter Seite. */
  home: StudioHome | null;
}

async function load<T>(path: string) {
  const data = await serverApi<T>(path);
  if (data === null) redirect('/anmelden');
  return data;
}

const NO_PAGE: SitePage = {
  id: '',
  kind: 'home',
  sections: [],
  seo_title: null,
  seo_description: null,
  og_image: null,
  updated_at: '',
};

async function helpUrl() {
  const language = (await cookies()).get('locale')?.value;
  return isLocale(language) ? helpOrigin() + '/?sprache=' + language : helpOrigin();
}

const footballPath = '/studio/vereinsheft';
const payoutViews = new Set([
  '/seite',
  '/seite/ansicht',
  '/studio',
  '/studio/angebote',
  '/studio/assistent',
  '/studio/einnahmen',
  '/studio/einstellungen',
  '/studio/kooperationen',
  '/studio/serien',
  '/studio/postfach',
  '/studio/rundnachrichten',
  '/studio/calls',
  '/studio/anfragen',
  '/studio/kurse',
  '/studio/ziel',
]);

export async function loadArea(target: string): Promise<AreaData> {
  const user = await requireUser(target);
  const path = target.split('?')[0]!;
  if (user.team && !user.team.roles.length) redirect('/team');
  if (!mayOpen(user, path)) redirect('/studio');
  const onboarding = user.team ? null : await serverApi<Onboarding>('/onboarding');
  if (!user.team && !onboarding?.completed) redirect('/start');

  const studio = path.startsWith('/studio');
  const root = path.split('/').slice(0, 3).join('/');
  const needsPayout = may(user, 'finance') && payoutViews.has(root);
  const needsPage = ['/seite', '/studio/website', '/studio/suche', '/studio/beitragsansicht'].includes(path);
  // Nur Ansichten mit Zahlungsbezug gleichen Stripe ab. Der Freigabestatus muss diesen Stand sehen.
  const payout = needsPayout ? await load<PayoutAccount>('/payout-account') : null;
  const creator = await load<Creator>('/creators/me');
  if (!allowsStudioPath(creator, path)) redirect(user.team ? '/studio' : '/studio/tarif');
  const needsHome =
    creator.status === 'published' && ['/studio', '/seite', '/studio/assistent'].includes(path);
  const football = user.team ? '/fm/studio?status=1' : '/fm/index?status=1';
  const [theme, state, features, page, lists, home, unread, notices, fm, help] = await Promise.all([
    load<Theme>('/creators/me/theme'),
    load<PublishState>('/creators/me/publish-state'),
    load<Page<FeatureState>>('/creators/me/features'),
    needsPage ? load<SitePage>('/pages/home') : NO_PAGE,
    loadLists(allowedLists(user, viewLists(path)), load),
    needsHome ? optionalApi<StudioHome>('/studio/home') : null,
    studio && may(user, 'inbox') ? optionalApi<InboxPage>(unreadPath('creator')) : null,
    studio && !user.team ? optionalApi<NoticePage>('/community-notices?limit=1') : null,
    path === footballPath
      ? serverApi<{ enabled: boolean }>(football, 'null')
      : studio && mayOpen(user, footballPath)
        ? optionalApi<{ enabled: boolean }>(football)
        : null,
    helpUrl(),
  ]);
  if (user.team && path === footballPath && !fm?.enabled) redirect('/studio');
  const step = (key: string) => state.checklist.find((item) => item.key === key);
  const consent = step('guardian_consent');
  return {
    helpUrl: help,
    football: !!fm?.enabled,
    user,
    creator,
    theme,
    state,
    page,
    home,
    guardian:
      onboarding?.guardian_consent_status ??
      (!consent ? 'not_required' : consent.done ? 'granted' : 'required'),
    features: features.items,
    ...lists,
    payout: payout ?? {
      status: step('payout_account')?.done ? 'active' : 'not_started',
      holder: consent ? 'guardian' : 'creator',
      country: null,
      requirements_due: [],
      payout_interval: 'daily',
      review_status: 'pending',
      review_reason: null,
    },
    unread: hasUnread(unread),
    notices: notices?.unread ?? 0,
  };
}
