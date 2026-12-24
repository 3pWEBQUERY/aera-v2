import type { avatarsDe } from './avatars-de';

export const avatarsEn: typeof avatarsDe = {
  avatars: {
    title: 'Avatars',
    lead: 'Choose a pack. Every member without a profile picture automatically gets an avatar from it on your page, always the same one. Anyone who uploads a picture keeps their own.',
    choose: 'Pack',
    active: 'Active',
    count: (n: number) => `${n}\u00a0designs`,
    none: ['No pack', 'Members without a picture show their initials.'],
    packs: {
      glow: ['Glow Beings', 'Simple shapes that shine in the dark and size you up.'],
      collage: ['Paper Faces', 'Odd heads, as if cut from colored card.'],
      heroes: ['Animal Heroes', 'From a fox in a wizard hat to a frog with a crown.'],
      doodles: ['Doodle Gang', 'Blobs of color with ink arms and big feelings.'],
      monsters: ['Clay Monsters', 'Loud, toothy and rather squishy.'],
    },
    preview: 'How it looks on your page',
    previewText: 'In comments, forums and chats, in your inbox and in your member list.',
    examples: [
      ['Lea Brunner', 'A new post at last, thank you!'],
      ['Noah', 'The last picture is my favorite.'],
      ['Mira K.', 'First time here, and I’m staying.'],
      ['Tim Vogt', 'When is the next part coming?'],
    ],
  },
};
