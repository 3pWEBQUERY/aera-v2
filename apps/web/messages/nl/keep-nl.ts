import type { keepDe } from '../keep-de';

export const keepNl: typeof keepDe = {
  keep: {
    welcome: {
      title: 'Verwelkoming',
      text: 'Nieuwe leden krijgen deze berichten automatisch van u in hun inbox.',
      on: 'Automatisch verzenden',
      onText: 'Geldt voor iedereen die vanaf nu lid wordt.',
      suggestion:
        'Hi {name}, geweldig om u hier te hebben! Kijk eens rond. Als u een vraag, gewoon antwoord op dit bericht.',
      when: (n: number) => `Wanneer moet u bericht ${n} versturen`,
      delay: (hours: number) =>
        hours === 0
          ? 'Direct na de toetreding'
          : hours % 24
            ? `Na ${hours} uur`
            : hours === 24
              ? 'Na één dag'
              : `Na ${hours / 24} dagen`,
      message: (n: number) => `Bericht ${n}`,
      remove: (n: number) => `Bericht ${n} verwijderen`,
      add: 'Bericht toevoegen',
      hint: '{name} wordt vervangen door de naam van het lid. Terugsturende leden krijgen deze berichten niet meer terug.',
      missing: 'Schrijf minstens één bericht eerst.',
      empty: 'Eén bericht is nog steeds leeg. Schrijf iets of verwijder het.',
      save: 'Welkomstwoord opslaan',
      saved: 'Nieuwe leden krijgen deze berichten vanaf nu.',
      savedOff: 'Niets wordt gestuurd tot je hem aanzet.',
    },
    loyalty: {
      title: 'Beloning loyaliteit',
      text: 'Iedereen die lang genoeg lid is geweest krijgt automatisch iets van je. Pauzes tellen niet mee.',
      none: 'Nog geen beloningen.',
      add: 'Beloning toevoegen',
      after: (n: number) => (n === 1 ? 'Na één maand' : `Na ${n} maanden`),
      change: (name: string) => `${name}: bewerkbeloning`,
      remove: (name: string) => `${name}: eindbeloning`,
      types: { badge: 'Badge', post: 'Bericht', product: 'Product', discount: 'Korting' },
      discount: (percent: number, months: number) =>
        months === 1 ? `${percent}% gedurende één maand` : `${percent}% voor ${months} maanden`,
      granted: (n: number) => `${n} gegeven`,
      months: 'Maanden als lid',
      monthsWrong: 'Voer een getal in van 1 tot 120.',
      reach: (n: number) =>
        n === 0
          ? 'Niemand is hier al zo lang.'
          : n === 1
            ? 'Een lid is hier al zo lang en zal ook beloond worden.'
            : `${n} leden zijn hier al zo lang en zullen ook beloond worden.`,
      reward: 'Beloning',
      badge: 'Tekst op de badge',
      badgeHint: 'Bijvoorbeeld hier voor een jaar. Het toont naast het lid terwijl het lidmaatschap loopt.',
      badgeWrong: 'Geef de badge een sms.',
      which: { post: 'Welke post?', product: 'Welk product?' },
      whichHint: 'Blijft toegankelijk zelfs na een annulering.',
      fields: {
        percent: 'Korting',
        months: 'Duur',
        month: (n: number) => (n === 1 ? 'Een maand' : `${n} maanden`),
      },
      discountHint:
        'Geldt vanaf de volgende betaling en alleen voor maandelijkse betalingen. Als er al een korting loopt, volgt deze.',
      message: 'Bericht mee, optioneel',
      messageHint: '{name} wordt vervangen door de naam van het lid.',
      messageOff: 'Berichten worden alleen verzonden als u uw postvak IN hebt ingeschakeld.',
      suggestion: 'Bedankt voor je loyaliteit, {name}!',
      save: 'Bespaar de beloning',
      saved: 'Gered. Beloningen worden automatisch gegeven.',
      end: 'Beëindig deze beloning?',
      endText: 'Alleen badges verdwijnen.',
      endNow: 'Einde',
      ended: 'Beloning beëindigd',
    },
    annual: {
      title: 'Jaarlijkse facturering aanbieden',
      text: 'Na twee betaalde maanden, leden zien hoeveel de jaarlijkse prijs bespaart op hun lidmaatschap pagina en krijg een e-mail over het.',
      on: 'Aanbieding automatisch',
      onText: 'Geldt voor niveaus waarvan de jaarlijkse prijs lager is dan twaalf maandelijkse prijzen.',
      saved: 'Jaarlijkse facturering wordt aangeboden.',
      savedOff: 'Jaarlijkse facturering wordt niet langer aangeboden.',
    },
    winBack: {
      title: 'Win voormalige leden terug',
      text: 'Mensen die geen lid meer zijn krijgen op deze momenten een e-mail met een persoonlijke korting.',
      after: (days) => `${days} dagen na het einde`,
      fields: {
        percent: 'Korting',
        none: 'Geen aanbod',
        months: 'Duur',
        month: (n) => (n === 1 ? 'Een maand' : `${n} maanden`),
      },
      hint: 'Een aanbieding is geldig voor 14 dagen en geldt voor maandelijkse prijzen. Het gaat alleen naar mensen die die tijd van nu af aan bereiken of deed in de laatste paar dagen, en het kan maximaal eenmaal in twaalf maanden worden gebruikt.',
      save: 'Aanbiedingen opslaan',
      saved: 'De aanbiedingen gaan automatisch uit.',
      savedOff: 'Gered, geen aanbiedingen.',
    },
  },
};
