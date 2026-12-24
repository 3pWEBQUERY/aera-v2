import type { keepDe } from './keep-de';

export const keepEn: typeof keepDe = {
  keep: {
    welcome: {
      title: 'Welcome',
      text: 'New members automatically get these messages from you in their inbox.',
      on: 'Send automatically',
      onText: 'Applies to everyone who becomes a member from now on.',
      suggestion:
        'Hi {name}, great to have you here! Take a look around. If you have a question, just reply to this message.',
      when: (n: number) => `When to send message ${n}`,
      delay: (hours: number) =>
        hours === 0
          ? 'Right after joining'
          : hours % 24
            ? `After ${hours} hours`
            : hours === 24
              ? 'After one day'
              : `After ${hours / 24} days`,
      message: (n: number) => `Message ${n}`,
      remove: (n: number) => `Remove message ${n}`,
      add: 'Add message',
      hint: '{name} is replaced with the member’s name. Returning members don’t get these messages again.',
      missing: 'Write at least one message first.',
      empty: 'One message is still empty. Write something or remove it.',
      save: 'Save welcome',
      saved: 'Saved. New members will get these messages from now on.',
      savedOff: 'Saved. Nothing is sent until you turn it on.',
    },
    annual: {
      title: 'Offer yearly billing',
      text: 'After two paid months, members see how much the yearly price saves on their memberships page and get one email about it.',
      on: 'Offer automatically',
      onText: 'Applies to tiers whose yearly price is below twelve monthly prices.',
      saved: 'Yearly billing is offered.',
      savedOff: 'Yearly billing is no longer offered.',
    },
  },
};
