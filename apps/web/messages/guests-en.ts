import { GUEST_POST_LIMIT, SPLIT_MAX_BPS } from '@aera/core/splits';
import type { guestErrorsDe, guestsDe } from './guests-de';

const most = SPLIT_MAX_BPS / 100;

export const guestsEn: typeof guestsDe = {
  guests: {
    title: 'Guest posts',
    none: 'Invite someone to write a post for your page. Invitations to you show up here too.',
    invite: 'Invite a guest',
    to: 'Who are you inviting?',
    toHint: 'The address of their page or just the name in it, for example lea.',
    percent: 'Guest’s share in percent',
    percentHint: `0 to ${most}. The share applies when someone buys or gifts this single post.`,
    topic: 'Topic (optional)',
    topicHint: 'What should it be about?',
    send: 'Send invitation',
    sent: 'Invitation is on its way',
    wrong: {
      required: 'Enter the address of a page.',
      not_found: 'This page doesn’t exist. Check the address.',
      own_page: 'That’s your own page.',
      percent: `Enter a number from 0 to ${most}.`,
    },

    hosting: 'Guest on your page',
    writing: 'You’re writing as a guest',
    share: (percent) => `${percent} % share`,
    noShare: 'no share',
    topicIs: (topic) => `Topic: ${topic}`,
    noteIs: (note) => `Note: ${note}`,
    host: {
      invited: 'Waiting for the post',
      submitted: 'Submitted. The draft is among your posts.',
      published: 'Published',
      removed: 'Deleted',
      declined: 'Declined',
      ended: 'Ended',
    },
    returned: 'Returned, waiting for a new version',
    guest: {
      invited: 'Waiting for your post',
      submitted: 'Submitted, not published yet',
      published: 'Published',
      removed: 'Taken off the page',
      declined: 'Declined',
      ended: 'Ended',
    },
    needsChange: 'Please revise it and submit it again',

    withdraw: 'Withdraw',
    inviteWithdrawn: 'Invitation withdrawn',
    open: 'Open draft',
    view: 'View',
    giveBack: 'Return',
    giveBackTitle: (name) => `Return the post to ${name}`,
    giveBackText: 'The draft disappears from your posts, including anything you changed.',
    note: 'What’s missing?',
    noteMissing: 'Briefly say what should change.',
    givenBack: 'Returned',

    decline: 'Decline',
    declined: 'Declined',
    submit: 'Submit',
    submitTitle: (name) => `Submit a post for ${name}`,
    pickPost: 'Which post?',
    pick: 'Select',
    pickHint: 'Write it like any other post and save it as a draft.',
    noPosts: 'You don’t have a post yet. Write one first and save it as a draft.',
    terms: (name) =>
      `${name} gets a copy as a draft and decides on price, access and publishing. Once published, the post stays there, with your name. Nothing changes about your own.`,
    termsShare: (percent) => `You get ${percent} % of every single purchase, after all fees.`,
    submitted: 'Submitted',
    postWrong: {
      required: 'Select a post.',
      not_found: 'This post no longer exists. Reload the page.',
      incomplete: 'Something is still missing from this post, such as a title, text or a file.',
      processing: 'A file is still being prepared. Try again in a few minutes.',
    },
    takeBack: 'Withdraw',
    takeBackTitle: 'Withdraw this post?',
    takeBackText: (name) =>
      `The draft disappears for ${name}. Your own post stays. To submit again you need a new invitation.`,
    takenBack: 'Post withdrawn',

    by: 'Guest post by',
    editorHint: (name) =>
      `Guest post by ${name}. You can change anything. Once published, the name appears with the post.`,
  },
};

export const guestErrorsEn: typeof guestErrorsDe = {
  already_published: 'The post has already been published.',
  host_storage_full: 'The other page has no room left for this video.',
  too_many_guests: `You can’t have more than ${GUEST_POST_LIMIT} open invitations. Withdraw one first.`,
};
