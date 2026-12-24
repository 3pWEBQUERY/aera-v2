import type { automationsDe } from './automations-de';

const delay = (hours: number) =>
  hours === 0
    ? 'right away'
    : hours === 1
      ? 'after an hour'
      : hours % 24
        ? `after ${hours} hours`
        : hours === 24
          ? 'after a day'
          : `after ${hours / 24} days`;
const upper = (text: string) => text[0]!.toUpperCase() + text.slice(1);

export const automationsEn: typeof automationsDe = {
  automations: {
    title: 'Automations',
    lead: 'You decide what happens on which occasion. Ovateo does the rest, even when you’re away.',
    inboxOff: 'Your inbox is turned off, so no messages are being sent. You can turn it on in your settings.',
    add: 'New automation',
    edit: 'Edit automation',
    ideas: 'Where would you like to start?',
    ideasText: 'Take a suggestion and make it your own, or start with an empty automation.',
    use: 'Use',
    useIdea: (name) => `Use “${name}”`,
    templates: [
      {
        name: 'Say thanks for a tip',
        trigger: 'tipped',
        delay_hours: 0,
        text: 'Hi {name}, thank you so much for your tip! It really helps.',
      },
      {
        name: 'Check in after a purchase',
        trigger: 'purchased',
        delay_hours: 72,
        text: 'Hi {name}, do you like what you bought? If something isn’t working, just reply here.',
      },
      {
        name: 'Ask why someone cancels',
        trigger: 'member_canceling',
        delay_hours: 24,
        text: 'Hi {name}, I’m sorry to see you go. Would you tell me what was missing?',
      },
    ],
    triggers: {
      member_started: 'Someone becomes a member',
      member_canceling: 'A member cancels',
      member_ended: 'A membership ends',
      followed: 'Someone follows you',
      purchased: 'Someone buys something',
      tipped: 'Someone leaves a tip',
    },
    names: {
      member_started: 'New member',
      member_canceling: 'Cancellation',
      member_ended: 'End of membership',
      followed: 'New follower',
      purchased: 'Purchase',
      tipped: 'Tip',
    },
    hints: {
      member_started: 'Your welcome for new members lives under “Keep members”. Both run side by side.',
      member_canceling: 'Counts as soon as someone cancels. Their paid time is still running then.',
      member_ended: 'Counts when access really ends. Anyone who rejoins before that is left out.',
      followed: 'Counts once per person. Following through a purchase doesn’t count.',
      purchased: 'Covers posts sold individually and products. Refunded purchases don’t count.',
      tipped: 'Counts as soon as the payment has arrived.',
    },
    when: (trigger, only) => (only.length ? `${trigger} (${only.join(', ')})` : trigger),
    then: (hours, what) => `${delay(hours)} ${what}`,
    messageStep: 'a message',
    accessStep: (name) => `access to “${name}”`,
    gone: 'No longer available',
    runs: ({ done, waiting, failed }) =>
      [
        done === 1 ? '1 step done' : `${done} steps done`,
        ...(waiting ? [`${waiting} scheduled`] : []),
        ...(failed ? [`${failed} failed`] : []),
      ].join(' · '),
    toggle: (name) => `Turn on ${name}`,
    turnedOn: 'Automation turned on',
    turnedOff: 'Automation turned off. Scheduled steps won’t run.',
    change: (name) => `Edit ${name}`,
    remove: (name) => `Delete ${name}`,
    removeTitle: (name) => `Delete “${name}”?`,
    removeText: (waiting) =>
      waiting
        ? `${waiting === 1 ? 'One scheduled step' : `${waiting} scheduled steps`} won’t run. What has already happened stays.`
        : 'What has already happened stays.',
    removeAction: 'Delete',
    removed: 'Automation deleted',
    full: (limit) => `You can’t have more than ${limit} automations. Delete one first.`,

    name: 'Name',
    nameHint: 'Just for you, nobody else sees it.',
    nameMissing: 'Give the automation a name.',
    ifTitle: 'When',
    trigger: 'Occasion',
    tiers: 'Only for these tiers',
    tiersHint: 'If you choose none, it applies to all tiers.',
    item: 'What they buy',
    anyItem: 'Anything',
    once: 'Only the first time',
    onceText: 'Happens once per person, even if the occasion comes up again.',
    thenTitle: 'Then',
    step: (n) => `Step ${n}`,
    removeStep: (n) => `Remove step ${n}`,
    addStep: 'Another step',
    types: { message: 'Message to their inbox', access: 'Give access' },
    delayOf: (n) => `Timing of step ${n}`,
    delay: (hours) => upper(delay(hours)),
    text: (n) => `Message in step ${n}`,
    textHint: '{name} is replaced with the person’s name.',
    textMissing: 'Write a message first.',
    accessTo: (n) => `Access in step ${n}`,
    accessHint: 'They only find out if you also send them a message.',
    accessMissing: 'Choose what they get access to. It has to be published.',
    daysOf: (n) => `Length of access in step ${n}`,
    forever: 'No end date',
    days: (n) => (n === 365 ? 'One year' : `${n} days`),
    on: 'Turned on',
    onText: 'Applies to everything that happens from now on.',
    saved: 'Automation saved',
    savedOff: 'Saved. Nothing happens until you turn it on.',
  },
};
