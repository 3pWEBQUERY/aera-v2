import type { packsDe } from './packs-de';

export const packsEn: typeof packsDe = {
  packs: {
    passes: 'Pass',
    passesText:
      'Fans pay once and can read all your posts for this long. Products are not included. You can leave out single posts in the editor under “More rules”.',
    times: { 24: '24 hours', 168: '7 days' },
    offer: (time) => `Offer for ${time}`,
    priceFor: (time) => `Price for ${time}`,
    passSaved: 'Pass saved.',
    amountMissing: 'Enter an amount between 1 and 1000.',
    payoutFirst: 'Fans will see it once your payouts are confirmed.',
    inPass: 'Included in the pass',
    bundles: 'Bundles',
    bundlesText: 'Sell several products and courses together for one price.',
    needsProducts: 'You need at least two published products or courses for this.',
    addBundle: 'Create bundle',
    editBundle: 'Edit bundle',
    newBundle: 'New bundle',
    name: 'Bundle name',
    nameMissing: 'Give your bundle a name.',
    contents: 'Contents of the bundle',
    contentsHint: 'Choose 2 to 20 published products or courses.',
    contentsMissing: 'Choose at least two published products or courses.',
    contentsMany: 'You can’t add more than 20.',
    contentsNote: 'Anyone who already bought the bundle keeps what was in it then.',
    draft: 'Draft',
    incomplete: 'Paused because something in it isn’t published.',
    count: (products, courses) =>
      [
        products && (products === 1 ? '1 product' : `${products} products`),
        courses && (courses === 1 ? '1 course' : `${courses} courses`),
      ]
        .filter(Boolean)
        .join(', '),
    delete: 'Delete bundle',
    deleted: 'Bundle deleted.',
    hide: 'Remove from shop',
    hidden: 'The bundle is no longer in your shop.',
    live: 'Your bundle is in the shop.',
    ready: 'Your bundle is ready.',
    pass: (time) => `Read everything for ${time}`,
    passText: 'Pay once, no subscription. Time starts when you pay.',
    passBuy: 'Buy pass',
    passOr: (time, price) => `Or read everything for ${time}: ${price}`,
    passUntil: (time) => `Your pass is valid until ${time}.`,
    passMore: 'Extend pass',
    inBundle: 'What’s inside',
    single: (price) => `${price} if bought separately`,
    owned: 'You own this',
  },
};
