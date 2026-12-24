import 'server-only';
import { redirect } from 'next/navigation';
import { unreadPath } from './inbox';
import { requireUser, serverApi } from './server';
import type {
  Bundle,
  Collection,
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
  passes: Pass[];
  posts: PostDraft[];
  collections: Collection[];
  templates: PricingTemplate[];
  /** Schlagworte, die es schon gibt. */
  tags: string[];
  payout: PayoutAccount;
  /** Im Postfach liegt etwas Ungelesenes. */
  unread: boolean;
  /** Nur bei veröffentlichter Seite. */
  home: StudioHome | null;
}

export async function loadArea(path: string): Promise<AreaData> {
  const user = await requireUser(path);
  const onboarding = await serverApi<Onboarding>('/onboarding');
  if (!onboarding?.completed) redirect('/start');
  const load = async <T>(path: string) => {
    const data = await serverApi<T>(path);
    if (data === null) redirect('/anmelden');
    return data;
  };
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
    passes,
    posts,
    collections,
    templates,
    tags,
    home,
    unread,
  ] = await Promise.all([
    load<Creator>('/creators/me'),
    load<Theme>('/creators/me/theme'),
    load<PublishState>('/creators/me/publish-state'),
    load<Page<FeatureState>>('/creators/me/features'),
    load<SitePage>('/pages/home'),
    load<Page<Tier>>('/tiers?limit=100'),
    load<Page<Product>>('/products?limit=100'),
    load<Page<Bundle>>('/bundles?limit=100'),
    load<Page<Pass>>('/passes'),
    load<Page<PostDraft>>('/posts?limit=50'),
    load<Page<Collection>>('/collections?limit=100'),
    load<Page<PricingTemplate>>('/pricing-templates?limit=100'),
    load<Page<{ name: string }>>('/tags?limit=100'),
    load<StudioHome>('/studio/home'),
    load<Page<Conversation>>(unreadPath('creator')),
  ]);
  return {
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
    passes: passes.items,
    posts: posts.items,
    collections: collections.items,
    templates: templates.items,
    tags: tags.items.map((tag) => tag.name),
    payout,
    unread: unread.items.length > 0,
    home: creator.status === 'published' ? home : null,
  };
}
