export const homeEn = {
  home: {
    metaTitle: 'Ovateo – Earn from your work, under your own name',
    metaDescription:
      'Memberships, single posts, tips, paid messages, downloads and physical goods on your own page. For fans: support independent creators directly.',
    example: 'Example',
    close: 'Close',
    menuTitle: 'Menu',
    nav: {
      label: 'Main navigation',
      home: 'Ovateo home',
      menu: 'Open menu',
      forCreators: 'For creators',
      membership: 'Membership',
      forFans: 'For fans',
      prices: 'Pricing',
      studio: 'Studio',
      discover: 'Discover',
      signIn: 'Sign in',
      account: 'My area',
      page: 'My page',
      create: 'Open a studio',
    },
    hero: {
      label: 'For independent creators',
      pricing: 'Start with no monthly fee',
      title1: 'Earn from',
      title2: 'your work.',
      title3: 'Under your own name.',
      lede: 'Sell memberships, posts, downloads and physical products directly to your fans. On your own page, at your own prices.',
      start: 'Open a studio',
      fans: 'Ovateo for fans',
      films: 'Four example profiles',
      filmsHint: 'Pick a film to view a profile',
      open: (name: string, place: string, example: string) => `${name}, ${place}, ${example}. Open profile`,
    },
    films: {
      pause: 'Pause films',
      play: 'Play films',
    },
    manifest: {
      title: 'What Ovateo is',
      text: 'Give your community a home. On Ovateo, fans can follow you for free, buy individual works or support you every month as members.',
    },
    ways: {
      title: 'Five ways',
      titleSecond: 'to get paid.',
      lede: 'Not every fan wants a subscription. On Ovateo you decide for every post what it costs and who sees it.',
      items: {
        membership: {
          name: 'Membership',
          text: 'Tiers with their own benefits, monthly or yearly. Members can pause, switch or cancel.',
        },
        post: {
          name: 'Single post',
          text: 'One post, one price. Fans unlock it without a subscription; an email address is enough.',
        },
        tip: {
          name: 'Tip',
          text: 'A thank-you with a message. When you stream, it shows up as an alert on screen.',
        },
        message: {
          name: 'Paid message',
          text: 'Fans write to you directly. If you do not answer within your deadline, the money goes back.',
        },
        product: {
          name: 'Digital product',
          text: 'Samples, presets, templates or a print as a file. Paid once, then ready to download.',
        },
      },
      note: 'The prices are examples. You set them yourself. Your own live streams follow later.',
    },
    glass: {
      title: 'Show that there',
      titleSecond: 'is more.',
      lede: 'Locked posts lie behind frosted glass. Fans see that something is waiting there. The original stays on the server until someone has access.',
      before: 'Without access',
      beforeText: 'Title, preview and price are visible. The content itself is not.',
      after: 'With access',
      afterText:
        'After the purchase, or with the right membership, the frosted glass dissolves without the page reloading.',
      figure: (name: string) =>
        `Example post by ${name}: behind frosted glass without access, visible with access.`,
      locked: (price: string) => `For members, ${price} on its own`,
      unlock: 'Unlock',
      open: 'Unlocked',
    },
    fans: {
      title: 'A guest in',
      titleSecond: 'their studios.',
      lede: 'Be there for the very first take. Ask questions before the episode comes out. On Ovateo, creative people share their work with the people who make it possible.',
      create: 'Create an account',
      account: 'My area',
      discover: 'Discover creators',
      facts: [
        {
          name: 'Buy without an account',
          text: 'For a single post your email address is enough.',
        },
        {
          name: 'Pay the way that suits you',
          text: 'By card, Apple Pay, Google Pay, TWINT or direct debit.',
        },
        {
          name: 'Pause or cancel',
          text: 'At any time under “Memberships” in your account.',
        },
      ],
    },
    calc: {
      title: 'What reaches',
      titleSecond: 'you.',
      lede: (standard: string, pro: string, proPrice: string) =>
        `Ovateo keeps ${standard} of your income, or ${pro} on the Pro plan for ${proPrice} a month. Move the sliders and see what that means over a year.`,
      plan: 'Plan',
      monthly: 'Monthly',
      platform: 'Platform fee',
      tips: 'Ovateo charges no platform fee on tips.',
      members: 'Paying members',
      price: 'Price per month',
      more: (rate: string) => `more a year than with a ${rate} platform fee`,
      atOvateo: (rate: string) => `With Ovateo, ${rate}`,
      atOther: (rate: string) => `With a ${rate} fee`,
      perMonth: (amount: string) => `${amount} a month`,
      note: (rate: string) => `Example on the Standard plan at ${rate}, before payment fees and taxes.`,
    },
    studio: {
      title: 'Inside',
      titleSecond: 'your studio.',
      lede: 'Publish your work, keep in touch with fans and see how much you earn from each payment.',
      rows: [
        {
          name: 'Your page',
          text: 'Add your logo, choose your colours and connect your own domain.',
        },
        {
          name: 'Patreon import',
          text: 'Import members from a CSV, match their tiers and invite them to join again on Ovateo.',
        },
        {
          name: 'Highlights',
          text: 'Turn long videos into short vertical clips and adjust the framing on Pro and higher plans.',
        },
        {
          name: 'Team',
          text: 'On Pro and higher plans, assign roles for editorial work, the inbox and finances.',
        },
        {
          name: 'Income',
          text: 'Every payment with gross, payment fee, platform fee and net.',
        },
        {
          name: 'Payout',
          text: 'Daily, weekly or monthly to your account.',
        },
        {
          name: 'Payment recovery',
          text: 'If a charge fails, we try again and ask the member for a new payment method.',
        },
        {
          name: 'Inbox',
          text: 'Messages and paid questions in one place, with a deadline.',
        },
        {
          name: 'Stream alerts',
          text: 'New members, purchases and tips as an overlay in OBS or Streamlabs.',
        },
        {
          name: 'Export',
          text: 'Members and payments as CSV, your content as a file.',
        },
      ],
    },
    start: {
      title: 'Your studio is set up',
      titleSecond: 'in five steps.',
      steps: [
        'What your page is called and where to find it.',
        'Music, art, text, stream or something else.',
        'Posts, membership, tips, inbox, shop.',
        'Profile picture, cover picture and your colour.',
        'A first tier or a tip.',
      ],
      action: 'Open a studio',
      note: 'Your page stays a draft until you publish it.',
    },
    profile: {
      publicPost: (title: string) => `Public post: ${title}`,
      members: 'For members',
    },
    footer: {
      studio: 'Your studio',
      fans: 'For you as a fan',
      about: 'About Ovateo',
      imprint: 'Legal notice',
      privacy: 'Privacy',
      terms: 'Terms of use',
      content: 'Content policy',
      language: 'Language',
      examples: 'Profiles marked “Example” are made up. They show what is possible on Ovateo.',
    },
  },
};
