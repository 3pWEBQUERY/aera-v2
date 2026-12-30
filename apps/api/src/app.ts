import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import Fastify from 'fastify';
import type { Context } from './context';
import { errorHandling } from './plugins/errors';
import { protection } from './plugins/protection';
import { realtime } from './plugins/realtime';
import { sessions } from './plugins/sessions';
import { zodValidation } from './plugins/validation';
import { adminRoutes } from './routes/admin';
import { adminAiRoutes } from './routes/admin-ai';
import { pilotRoutes } from './routes/admin-pilot';
import { adminCreatorRoutes } from './routes/admin-creators';
import { adminPaymentRoutes } from './routes/admin-payments';
import { adminPlatformRoutes } from './routes/admin-platform';
import { adminScanRoutes } from './routes/admin-scans';
import { adminServerRoutes } from './routes/admin-server';
import { adminUserRoutes } from './routes/admin-users';
import { analyticsRoutes } from './routes/analytics';
import { channelWebhooks } from './routes/channel-webhooks';
import { campaignRoutes } from './routes/campaigns';
import { checkoutRoutes } from './routes/checkout';
import { collectionRoutes } from './routes/collections';
import { broadcastRoutes } from './routes/broadcasts';
import { conversationRoutes } from './routes/conversations';
import { commentRoutes } from './routes/comments';
import { chatRoutes } from './routes/chat';
import { communityRoutes } from './routes/community';
import { footballRoutes } from './routes/football';
import { forumRoutes } from './routes/forums';
import { forumThreadRoutes } from './routes/forum-threads';
import { forumWikiRoutes } from './routes/forum-wiki';
import { websiteRoutes } from './routes/website';
import { creatorRoutes } from './routes/creator';
import { certificateRoutes, domainRoutes } from './routes/domains';
import { downloadRoutes } from './routes/downloads';
import { emailLinkRoutes } from './routes/email-link';
import { emailUnsubscribeRoutes } from './routes/email-unsubscribe';
import { linkBookingRoutes } from './routes/link-bookings';
import { linkPagesRoutes } from './routes/link-pages';
import { linkRequestRoutes } from './routes/link-requests';
import { linkPageRoutes } from './routes/links';
import { avatarPackRoutes } from './routes/avatar-packs';
import { wishlistRoutes } from './routes/wishlist';
import { goalRoutes } from './routes/goals';
import { highlightRoutes } from './routes/highlights';
import { fanHubRoutes } from './routes/fan-hub';
import { offerTestRoutes } from './routes/offer-tests';
import { growthRoutes, shortLinkRoutes } from './routes/growth';
import { fanLinkRoutes, fanReferralRoutes } from './routes/fan-referrals';
import { exportRoutes } from './routes/exports';
import { guardianRoutes } from './routes/guardian';
import { healthRoutes } from './routes/health';
import { alertRoutes } from './routes/alerts';
import { inboxGroupRoutes } from './routes/inbox-groups';
import { inboxRoutes } from './routes/inbox';
import { meRoutes } from './routes/me';
import { discoverRoutes } from './routes/discover';
import { discordRoutes } from './routes/discord';
import { socialProfileRoutes } from './routes/social-profiles';
import { integrationRoutes } from './routes/integrations';
import { marketRoutes } from './routes/market';
import { ecosystemRoutes } from './routes/ecosystem';
import { episodeRoutes } from './routes/episodes';
import { streamRoutes } from './routes/stream';
import { libraryRoutes } from './routes/library';
import { notificationRoutes } from './routes/notifications';
import { mediaRoutes } from './routes/media';
import { memberRoutes } from './routes/members';
import { mfaRoutes } from './routes/mfa';
import { oauthRoutes } from './routes/oauth';
import { onboardingRoutes } from './routes/onboarding';
import { passkeyRoutes } from './routes/passkeys';
import { paymentMethodRoutes } from './routes/payment-methods';
import { paymentRoutes } from './routes/payments';
import { personalDataRoutes } from './routes/personal-data';
import { payoutRoutes, stripeAccountWebhook } from './routes/payouts';
import { planRoutes } from './routes/plans';
import { postRoutes } from './routes/posts';
import { priceSuggestionRoutes } from './routes/price-suggestions';
import { pricingTemplateRoutes } from './routes/pricing-templates';
import { giftRoutes } from './routes/gifts';
import { bundleRoutes } from './routes/bundles';
import { guestPostRoutes } from './routes/guest-posts';
import { courseRoutes } from './routes/courses';
import { learningRoutes } from './routes/learning';
import { passRoutes } from './routes/passes';
import { promoCodeRoutes } from './routes/promo-codes';
import { privacyRoutes } from './routes/privacy';
import { podcastRoutes } from './routes/podcasts';
import { shopRoutes } from './routes/shop';
import { productRoutes } from './routes/products';
import { publicPageRoutes } from './routes/public-page';
import { importRoutes } from './routes/imports';
import { referralRoutes } from './routes/referrals';
import { automationRoutes } from './routes/automations';
import { recommendationRoutes } from './routes/recommendations';
import { retentionRoutes } from './routes/retention';
import { reportRoutes } from './routes/reports';
import { callRoutes } from './routes/calls';
import { callRoomRoutes } from './routes/call-room';
import { groupSessionRoutes } from './routes/group-sessions';
import { groupRoomRoutes } from './routes/group-room';
import { requestRoutes } from './routes/requests';
import { emailWebhook } from './routes/email-webhook';
import { stripeWebhook } from './routes/stripe-webhook';
import { collectSchemas } from './lib/astra-tools';
import { astraRoutes } from './routes/astra';
import { assistantRoutes } from './routes/assistant';
import { studioRoutes } from './routes/studio';
import { supportRoutes } from './routes/support';
import { splitRoutes } from './routes/splits';
import { statementRoutes } from './routes/statements';
import { purchaseRoutes } from './routes/purchases';
import { subscriptionRoutes } from './routes/subscriptions';
import { teamRoutes } from './routes/team';
import { translationRoutes } from './routes/translations';
import { tierRoutes } from './routes/tiers';

declare module 'fastify' {
  interface FastifyInstance {
    ctx: Context;
  }
}

/** Podcast-Apps kennen nur Adressen; das Geheimnis eines Feeds steht darum im Pfad (I-9). */
const withoutSecrets = (url: string) => url.split('?')[0]!.replace(/^(\/v1\/podcast\/)[^/]+/, '$1…');

export async function buildApp(ctx: Context) {
  const app = Fastify({
    logger:
      ctx.env.NODE_ENV === 'test'
        ? false
        : {
            serializers: {
              // Ohne Abfrageteil und ohne das Geheimnis eines Podcast-Feeds: Bei der Rückkehr von Apple und Google stehen dort Einmal-Codes.
              req: (req) => ({ method: req.method, path: withoutSecrets(req.url), ip: req.ip }),
            },
          },
    trustProxy: (_address, hop) => hop < ctx.env.TRUSTED_PROXY_HOPS,
    bodyLimit: 256 * 1024,
  });
  app.decorate('ctx', ctx);

  const astraSchemas = collectSchemas(app);
  zodValidation(app);
  await app.register(errorHandling);
  await app.register(helmet, { contentSecurityPolicy: { directives: { defaultSrc: ["'none'"] } } });
  await app.register(cookie);
  await app.register(realtime);
  await app.register(healthRoutes);
  await app.register(stripeWebhook);
  await app.register(stripeAccountWebhook);
  await app.register(emailWebhook);
  await app.register(channelWebhooks);
  await app.register(shortLinkRoutes);
  await app.register(fanLinkRoutes);
  await app.register(certificateRoutes);
  await app.register(async (v1) => {
    v1.addHook('onSend', async (_request, reply) => {
      if (!reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store');
    });
    await v1.register(protection);
    await v1.register(sessions);
    for (const routes of [
      emailLinkRoutes,
      passkeyRoutes,
      oauthRoutes,
      mfaRoutes,
      meRoutes,
      privacyRoutes,
      onboardingRoutes,
      guardianRoutes,
      emailUnsubscribeRoutes,
      mediaRoutes,
      downloadRoutes,
      creatorRoutes,
      websiteRoutes,
      planRoutes,
      linkPageRoutes,
      linkBookingRoutes,
      linkPagesRoutes,
      linkRequestRoutes,
      teamRoutes,
      tierRoutes,
      shopRoutes,
      productRoutes,
      priceSuggestionRoutes,
      postRoutes,
      commentRoutes,
      footballRoutes,
      forumRoutes,
      forumThreadRoutes,
      forumWikiRoutes,
      communityRoutes,
      chatRoutes,
      discoverRoutes,
      libraryRoutes,
      podcastRoutes,
      notificationRoutes,
      personalDataRoutes,
      collectionRoutes,
      pricingTemplateRoutes,
      promoCodeRoutes,
      bundleRoutes,
      guestPostRoutes,
      courseRoutes,
      learningRoutes,
      passRoutes,
      giftRoutes,
      paymentRoutes,
      statementRoutes,
      paymentMethodRoutes,
      purchaseRoutes,
      subscriptionRoutes,
      automationRoutes,
      retentionRoutes,
      payoutRoutes,
      memberRoutes,
      analyticsRoutes,
      exportRoutes,
      studioRoutes,
      assistantRoutes,
      astraRoutes(app, astraSchemas),
      growthRoutes,
      offerTestRoutes,
      fanHubRoutes,
      domainRoutes,
      translationRoutes,
      referralRoutes,
      fanReferralRoutes,
      recommendationRoutes,
      splitRoutes,
      campaignRoutes,
      goalRoutes,
      wishlistRoutes,
      avatarPackRoutes,
      highlightRoutes,
      importRoutes,
      publicPageRoutes,
      conversationRoutes,
      inboxRoutes,
      inboxGroupRoutes,
      broadcastRoutes,
      callRoutes,
      callRoomRoutes,
      groupSessionRoutes,
      groupRoomRoutes,
      requestRoutes,
      alertRoutes,
      integrationRoutes,
      socialProfileRoutes,
      discordRoutes,
      streamRoutes,
      episodeRoutes,
      ecosystemRoutes,
      marketRoutes,
      reportRoutes,
      adminRoutes,
      adminCreatorRoutes,
      pilotRoutes,
      adminPaymentRoutes,
      adminPlatformRoutes,
      adminAiRoutes,
      adminScanRoutes,
      adminServerRoutes,
      adminUserRoutes,
      supportRoutes,
      checkoutRoutes,
    ]) {
      await v1.register(routes, { prefix: '/v1' });
    }
  });
  return app;
}
