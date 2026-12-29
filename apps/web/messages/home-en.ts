export const homeEn = {
  home: {
    metaTitle: 'Ovateo – Memberships and online shops for creators',
    metaDescription:
      'Sell memberships, posts, downloads and physical products on your own creator page. Fans can follow you for free and send tips.',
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
    roadmap: {
      label: 'Roadmap',
      metaTitle: 'Ovateo roadmap – Apps and new features',
      title: 'What’s',
      accent: 'next?',
      intro:
        'Ovateo is already on the web. See which apps we’re building and what we have planned for creators and fans.',
      jump: 'View roadmap',
      heading: 'Our roadmap',
      filter: 'Filter by status',
      all: 'All',
      building: 'In development',
      planned: 'Planned',
      available: 'Available',
      note: 'Our plans may change. We’ll share release dates as soon as they’re confirmed.',
      ios: {
        title: 'iOS app',
        text: 'Save posts to read offline on your iPhone or iPad and get notified when you receive a message.',
      },
      mac: {
        title: 'Mac app',
        text: 'Drag and drop to design your page on your Mac. Pick up where you left off with your drafts in Studio.',
      },
      windows: {
        title: 'Windows app',
        text: 'Write and publish posts on your PC. Press Ctrl + K to jump straight to your tools in Studio.',
      },
      android: {
        title: 'Android app',
        text: 'We’re planning a dedicated Android app. For now, you can add Ovateo to your home screen from your browser.',
      },
      live: {
        title: 'Live streams',
        text: 'We want to let you go live from your Ovateo page and invite fans into your studio.',
      },
      web: {
        title: 'Web app',
        text: 'Discover creators, become a member and read posts in your browser. You can install the web app on supported devices.',
      },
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
      text: 'Ovateo is a platform for independent creators. On your page, fans can follow you for free, buy individual works or become members.',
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
