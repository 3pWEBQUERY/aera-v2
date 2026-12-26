import 'server-only';
import { isLocale } from '@aera/core/translation';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { NoticePage } from './community';
import { helpOrigin } from './config';
import { unreadPath } from './inbox';
import { requireUser, serverApi } from './server';
import { allowsStudioPath, may, mayOpen } from './team';
import type {
  Bundle,
  Collection,
  Course,
  Conversation,
  Creator,
  FeatureState,
  GuardianStatus,
  Onboarding,
  Page,
  Pass,
  PayoutAccount,
  PostDraft,
  PricingTemplate,
  Product,
  PublishState,
  SitePage,
  StudioHome,
  Theme,
  Tier,
  User,
} from './types';

/** Alles, was «Mein Bereich» zeigt. Nach jeder Änderung lädt die Seite diesen Stand neu. */
export interface AreaData {
  helpUrl: string;
  football: boolean;
  user: User;
  creator: Creator;
  theme: Theme;
  guardian: GuardianStatus;
  state: PublishState;
  features: FeatureState[];
  page: SitePage;
  tiers: Tier[];
  products: Product[];
  bundles: Bundle[];
  courses: Course[];
  passes: Pass[];
  posts: PostDraft[];
  collections: Collection[];
  templates: PricingTemplate[];
  /** Schlagworte, die es schon gibt. */
  tags: string[];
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

/** Was ein Teammitglied mit seinen Rollen nicht laden darf, bleibt leer. */
const NONE = { items: [], next_cursor: null };
const NO_PAGE: SitePage = {
  id: '',
  sections: [],
  seo_title: null,
  seo_description: null,
  og_image: null,
  updated_at: '',
};

export async function loadArea(path: string): Promise<AreaData> {
  const data = await areaData(path);
  if (!allowsStudioPath(data.creator, path)) redirect(data.user.team ? '/studio' : '/studio/tarif');
  return data;
}

async function helpUrl() {
  const language = (await cookies()).get('locale')?.value;
  return isLocale(language) ? helpOrigin() + '/?sprache=' + language : helpOrigin();
}

async function areaData(path: string): Promise<AreaData> {
  const user = await requireUser(path);
  if (user.team) return loadTeamArea(user, path);
  const onboarding = await serverApi<Onboarding>('/onboarding');
  if (!onboarding?.completed) redirect('/start');
  // Auszahlung zuerst: Sie holt den Stand bei Stripe, von dem die anderen abhängen.
  const payout = await load<PayoutAccount>('/payout-account');
  const [
    creator,
    theme,
    state,
    features,
    page,
    tiers,
    products,
    bundles,
    courses,
    passes,
    posts,
    collections,
    templates,
    tags,
    home,
    unread,
    notices,
  ] = await Promise.all([
    load<Creator>('/creators/me'),
    load<Theme>('/creators/me/theme'),
    load<PublishState>('/creators/me/publish-state'),
    load<Page<FeatureState>>('/creators/me/features'),
    load<SitePage>('/pages/home'),
    load<Page<Tier>>('/tiers?limit=100'),
    load<Page<Product>>('/products?limit=100'),
    load<Page<Bundle>>('/bundles?limit=100'),
    load<Page<Course>>('/courses?limit=100'),
    load<Page<Pass>>('/passes'),
    load<Page<PostDraft>>('/posts?limit=50'),
    load<Page<Collection>>('/collections?limit=100'),
    load<Page<PricingTemplate>>('/pricing-templates?limit=100'),
    load<Page<{ name: string }>>('/tags?limit=100'),
    load<StudioHome>('/studio/home'),
    load<Page<Conversation>>(unreadPath('creator')),
    load<NoticePage>('/community-notices?limit=1'),
  ]);
  return {
    helpUrl: await helpUrl(),
    football: !!(await serverApi<{ enabled: boolean }>('/fm/index?status=1', 'null'))?.enabled,
    user,
    creator,
    theme,
    guardian: onboarding.guardian_consent_status,
    state,
    features: features.items,
    page,
    tiers: tiers.items,
    products: products.items,
    bundles: bundles.items,
    courses: courses.items,
    passes: passes.items,
    posts: posts.items,
    collections: collections.items,
    templates: templates.items,
    tags: tags.items.map((tag) => tag.name),
    payout,
    unread: unread.items.length > 0,
    notices: notices.unread,
    home: creator.status === 'published' ? home : null,
  };
}

/** Das Studio aus der Sicht eines Teammitglieds (ST-9): nur, was seine Rollen erlauben. */
async function loadTeamArea(user: User, path: string): Promise<AreaData> {
  // Ohne Rolle, etwa weil der Tarif der Seite kein Team mehr enthält, gibt es hier nichts zu tun.
  if (!user.team!.roles.length) redirect('/team');
  if (!mayOpen(user, path)) redirect('/studio');
  const [editorial, inbox, finance] = [may(user, 'editorial'), may(user, 'inbox'), may(user, 'finance')];
  const footballPath = '/studio/football-manager';
  const [
    creator,
    theme,
    state,
    features,
    tiers,
    home,
    posts,
    collections,
    templates,
    tags,
    unread,
    payout,
    football,
  ] = await Promise.all([
    load<Creator>('/creators/me'),
    load<Theme>('/creators/me/theme'),
    load<PublishState>('/creators/me/publish-state'),
    load<Page<FeatureState>>('/creators/me/features'),
    load<Page<Tier>>('/tiers?limit=100'),
    load<StudioHome>('/studio/home'),
    editorial ? load<Page<PostDraft>>('/posts?limit=50') : NONE,
    editorial ? load<Page<Collection>>('/collections?limit=100') : NONE,
    editorial ? load<Page<PricingTemplate>>('/pricing-templates?limit=100') : NONE,
    editorial ? load<Page<{ name: string }>>('/tags?limit=100') : NONE,
    inbox ? load<Page<Conversation>>(unreadPath('creator')) : NONE,
    finance ? load<PayoutAccount>('/payout-account') : null,
    mayOpen(user, footballPath) ? serverApi<{ enabled: boolean }>('/fm/studio?status=1', 'null') : null,
  ]);
  if (path === footballPath && !football?.enabled) redirect('/studio');
  const step = (key: string) => state.checklist.find((item) => item.key === key);
  const consent = step('guardian_consent');
  return {
    helpUrl: await helpUrl(),
    football: !!football?.enabled,
    user,
    creator,
    theme,
    guardian: !consent ? 'not_required' : consent.done ? 'granted' : 'required',
    state,
    features: features.items,
    page: NO_PAGE,
    tiers: tiers.items,
    products: [],
    bundles: [],
    courses: [],
    passes: [],
    posts: posts.items,
    collections: collections.items,
    templates: templates.items,
    tags: tags.items.map((tag) => tag.name),
    payout: payout ?? {
      status: step('payout_account')?.done ? 'active' : 'not_started',
      holder: consent ? 'guardian' : 'creator',
      country: null,
      requirements_due: [],
      payout_interval: 'daily',
      review_status: 'pending',
      review_reason: null,
    },
    unread: unread.items.length > 0,
    notices: 0,
    home: creator.status === 'published' ? home : null,
  };
}
