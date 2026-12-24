import type { streamDe } from './stream-de';

export const streamEn: typeof streamDe = {
  stream: {
    overlays: 'Overlays',
    overlaysIntro:
      'Show on your stream who supported you last, who gave the most, or how close you are to your funding goal. Each overlay is a browser source of its own.',
    add: 'Add overlay',
    kinds: { recent: 'Recent supporters', top: 'Leaderboard', goal: 'Funding goal' },
    periods: { day: 'Last 24 hours', week: 'Last 7 days', month: 'Last 30 days', all: 'All time' },
    recentTitle: 'Recent supporters',
    topTitle: {
      day: 'Top today',
      week: 'Top this week',
      month: 'Top this month',
      all: 'Top supporters',
    },
    nobody: 'Someone',
    nobodyYet: 'Nobody yet. Be the first!',
    editLabel: (name) => `Customize ${name}`,
    editTitle: 'Customize overlay',
    count: 'Number of places',
    period: 'Period',
    showAmount: 'Show amounts',
    showAmountRecent: 'The amount appears next to each name.',
    showAmountTop: 'The total in your currency appears next to each name. Fans without a name don’t count.',
    showAmountGoal: 'Without amounts, it only shows the percentage reached.',
    goalExample: 'New microphone',
    goalNote: 'The overlay shows the goal on your page. If there is none, it stays empty on stream.',
    toGoal: 'Go to funding goal',
    removeText: 'This overlay will no longer appear in OBS. This can’t be undone.',
    linkText:
      'Copy it now, we won’t show it again. Anyone with this link can see this overlay, so don’t show it on stream.',
    steps: [
      'In OBS or Streamlabs, add a browser source under “Sources”.',
      'Paste the link as the URL, with width 400 and height 600.',
      'Move the overlay where you want it. It updates by itself.',
    ],

    messages: 'Messages on stream',
    messagesIntro:
      'This applies to messages fans write with a tip. They appear in the alert if your source shows them.',
    approval: 'Show only after approval',
    approvalHint:
      'The alert waits until you or your moderator decides. If rejected, it runs without the message.',
    readAloud: 'Read message aloud',
    readAloudHint: 'After the sound, a computer voice reads the text.',
    minimum: 'Message from this amount',
    minimumHint: 'Below it, the alert runs without the message. Leave empty to always include it.',
    moderatorLink: 'Link for your moderator',
    moderatorHint: 'Lets someone approve messages for you, without an account.',
    moderatorOn: 'There is a valid link. We won’t show it again.',
    moderatorCreate: 'Create link',
    moderatorRevoke: 'Revoke',
    moderatorRevoked: 'The link no longer works.',
    moderatorRenew: 'The current link will stop working. Send the new one to your moderator.',
    moderatorText:
      'Copy it now, we won’t show it again. Anyone with this link can see waiting messages and decide on them. Only give it to people you trust.',
    pending: 'Waiting for approval',
    nonePending: 'No messages are waiting. New ones appear here by themselves.',
    approve: 'Approve',
    approveLabel: (name) => `Approve message from ${name}`,
    reject: 'Reject',
    rejectLabel: (name) => `Reject message from ${name}`,

    moderationTitle: (name) => `Messages on ${name}’s stream`,
    moderationLead: 'Approved messages appear right away. Nobody sees rejected ones on stream.',
    moderationLoading: 'Loading messages …',
    moderationOffline: 'No connection right now. We’ll keep trying.',
    moderationInvalid: 'This link no longer works',
    moderationInvalidLead: 'Ask the person who is streaming for a new one.',
  },
};
