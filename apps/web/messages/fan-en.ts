import type { fanDe } from './fan-de';

export const fanEn: typeof fanDe = {
  comments: {
    title: (n: number) => (n === 0 ? 'Comments' : n === 1 ? 'One comment' : `${n} comments`),
    reactions: 'Reactions',
    emoji: { '❤️': 'Like', '👏': 'Applause', '🔥': 'Fire', '😂': 'Funny', '😮': 'Surprising' } as Record<
      string,
      string
    >,
    write: 'Write a comment',
    send: 'Comment',
    sent: 'Comment published.',
    missing: 'Write something first.',
    name: 'Your name',
    nameHint: 'It appears publicly next to your comments. You can change it in your account.',
    nameMissing: 'You need a name to comment.',
    signIn: 'Sign in',
    signInText: 'to comment.',
    unnamed: 'No name',
    creator: 'Creator',
    edited: 'edited',
    pinned: 'Pinned',
    hidden: 'Hidden. Only the creator and the person who wrote it can still see it.',
    reply: 'Reply',
    replyTo: (name: string) => `Reply to ${name}`,
    more: (name: string) => `More about the comment by ${name}`,
    edit: 'Edit',
    save: 'Save',
    cancel: 'Cancel',
    pin: 'Pin',
    unpin: 'Unpin',
    hide: 'Hide',
    show: 'Show again',
    remove: 'Delete',
    removed: 'Comment deleted.',
    older: 'Older comments',
  },
};
