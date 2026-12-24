import { SPLIT_INVITE_DAYS, SPLIT_MAX_BPS } from '@aera/core/splits';
import type { splitErrorsDe, splitsDe } from './splits-de';

const most = SPLIT_MAX_BPS / 100;

export const splitsEn: typeof splitsDe = {
  splits: {
    lead: 'Automatically pass on part of your earnings, for a post you made together or as a fixed share, for example for editing or moderation.',
    share: 'Share revenue',
    given: 'You give',
    givenNone: 'You’re not sharing revenue with anyone.',
    received: 'You get',
    receivedNone: 'When someone offers you a share, it shows up here.',
    income: 'Shares received',
    incomeNone: 'No payments yet. This is where you’ll see what you got and for what.',
    incomeFrom: (name) => `from ${name}`,
    incomeReturned: (amount) => `${amount} refunded`,
    secure: 'To share revenue or accept a share, you need a second factor.',

    to: 'With whom?',
    toHint: `Email address or page address. They have ${SPLIT_INVITE_DAYS} days to accept.`,
    what: 'Of what?',
    scope: { post: 'A post', product: 'A product', page: 'The whole page' },
    post: 'Post',
    product: 'Product',
    pick: 'Select',
    noPosts: 'You don’t have any posts yet.',
    noProducts: 'You don’t have any products yet.',
    kinds: 'Which earnings?',
    kind: {
      memberships: 'Memberships',
      posts: 'Posts and passes',
      products: 'Products and bundles',
      contact: 'Messages, requests and calls',
      tips: 'Tips',
    },
    kindShort: {
      memberships: 'memberships',
      posts: 'posts',
      products: 'products',
      contact: 'messages',
      tips: 'tips',
    },
    percent: 'Share in percent',
    percentHint: `1 to ${most}. Calculated from what’s left for you after all fees.`,
    example: (given, all) => `If you’re left with ${all} after fees, ${given} of it is passed on.`,
    role: 'What for? (optional)',
    roleHint: 'For example editing, moderation or music. Only the two of you see this.',
    postNote:
      'Counts when someone buys or gifts this post on its own. Memberships don’t belong to any single post.',
    send: 'Send invitation',
    sent: 'Invitation is on its way',
    wrong: {
      required: 'Enter an email address or the address of a page.',
      not_found: 'This page doesn’t exist. Check the address or use their email address.',
      own_page: 'That’s you.',
      taken: 'This person already has a share here. End that one first.',
      target: 'Choose what the share applies to.',
      kinds: 'Choose at least one kind of earnings.',
      percent: `Enter a number from 1 to ${most}.`,
      too_much: `You can pass on ${most}% at most in total. Lower this share or end another one.`,
    },

    of: (percent, about) => `${percent}% of ${about}`,
    gives: (percent, about) => `You get ${percent}% of ${about}`,
    quoted: (title) => `“${title}”`,
    status: {
      invited: 'Waiting for an answer',
      expired: 'Expired',
      active: 'Active',
      declined: 'Declined',
      ended: 'Ended',
    },
    since: (date) => `since ${date}`,
    until: (date) => `valid until ${date}`,
    withdraw: 'Withdraw',
    withdrawn: 'Invitation withdrawn',
    remove: 'Remove',
    end: 'End',
    ended: 'Share ended',
    endTitle: (name) => `End ${name}’s share?`,
    endText: 'It no longer applies to new payments. What’s already been shared stays shared.',
    leaveTitle: (name) => `Give up your share from ${name}?`,
    leaveText: 'You won’t get anything from new payments. What you’ve already received stays yours.',
    accept: 'Accept',
    accepted: 'Accepted. From now on you get your share of every payment.',
    decline: 'Decline',
    declined: 'Declined',
    needsPage: [
      'You need a page to accept',
      'Your share arrives through your payout account, which belongs to a creator page. It’s free and you don’t have to publish anything.',
    ],
    needsPageAction: 'Set up page',
    needsPayout: ['Set up payouts first', 'You need a payout account for your share to reach you.'],
    needsPayoutAction: 'Set up payouts',

    title: 'Shares',
    empty: 'Nobody has offered you a share yet.',
    emptyText: (email) =>
      `You’re signed in as ${email}. If the invitation went to a different address, sign in with that one.`,
  },
};

export const splitErrorsEn: typeof splitErrorsDe = {
  payout_required: 'Set up payouts first, then you can accept.',
  creator_required: 'You need a page of your own for this.',
  too_many_splits: 'That’s the maximum number of shares. End one first.',
};
