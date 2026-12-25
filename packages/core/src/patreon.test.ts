import { expect, it } from 'vitest';
import { readPatreonFile } from './patreon';

const read = (text: string) => readPatreonFile(new TextEncoder().encode(text));

it('liest die Ausgabe von Patreon und lässt Ehemalige weg', () => {
  const file = read(
    '\uFEFF' +
      `Name,Email,Discord,Patron Status,Follows You,Free Member,Lifetime Amount,Pledge Amount,Charge Frequency,Tier,Patronage Since Date,Last Charge Status,Currency
"Muster, Anna",Anna@Example.com,,Active patron,No,No,60.00,5.00,monthly,Fan,2026-01-31 10:11:12.000,Paid,USD
Ben,ben@example.com,,Declined patron,No,No,5.00,5.00,monthly,Fan,2026-02-01 10:11:12.000,Declined,USD
"Cléo ""C""",cleo@example.com,,Active patron,No,No,50.00,54.00,annual,Fan,,Paid,USD
Dana,dana@example.com,,Former patron,No,No,5.00,5.00,monthly,Fan,,Paid,USD
Eli,eli@example.com,,,No,Yes,0,0.00,,,,,USD
Finn,keine-adresse,,Active patron,No,No,5.00,5.00,monthly,Fan,,Paid,USD
Gast,gast@example.com,,Active patron,No,No,3.00,3.00,monthly,,,Paid,USD
`.replaceAll('\n', '\r\n'),
  );
  expect(file).toEqual({
    members: [
      { email: 'anna@example.com', name: 'Muster, Anna', tier: 'fan', since: '2026-01-31' },
      { email: 'ben@example.com', name: 'Ben', tier: 'fan', since: '2026-02-01' },
      { email: 'cleo@example.com', name: 'Cléo "C"', tier: 'fan', since: null },
      { email: 'gast@example.com', name: 'Gast', tier: null, since: null },
    ],
    tiers: [{ key: 'fan', name: 'Fan', amount_minor: 500, currency: 'USD' }],
  });
});

it('kommt mit einer in Excel gespeicherten Datei zurecht', () => {
  const text = 'E-Mail;Name;Tier;Pledge Amount\r\nzoe@example.com;Zoé;Förderin;€1.200,50';
  const bytes = Uint8Array.from([...text].map((c) => (c === '€' ? 0x80 : c.charCodeAt(0))));
  expect(readPatreonFile(bytes)).toEqual({
    members: [{ email: 'zoe@example.com', name: 'Zoé', tier: 'förderin', since: null }],
    tiers: [{ key: 'förderin', name: 'Förderin', amount_minor: 120_050, currency: 'EUR' }],
  });
});

it('sagt, was mit der Datei nicht stimmt', () => {
  expect(read('Name,Tier\nAnna,Fan')).toEqual({ problem: 'no_email' });
  expect(read('Email,Patron Status\nanna@example.com,Former patron')).toEqual({ problem: 'no_members' });
  expect(read('PK\0\0')).toEqual({ problem: 'not_csv' });
  expect(read('')).toEqual({ problem: 'no_email' });
});

it('liest deutsche Exporte, zählt doppelte Adressen nur einmal und ignoriert Jahresbeträge', () => {
  const file = read(
    [
      'sep=;',
      'E-Mail-Adresse;Name;Mitgliedsstatus;Kostenloses Mitglied;Beitrag;Stufe;Währung;Abrechnungsintervall;Mitglied seit',
      'lea@example.com;Lea;Aktiv;Nein;1,00;Alt;CHF;Monatlich;',
      'Lea@example.com;"Lea; B";Aktiv;Nein;5,50;Crew;CHF;Monatlich;29.02.2024',
      'ben@example.com;Ben;Aktiv;Nein;60;Crew;CHF;Jährlich;2026-02-30',
      'tom@example.com;Tom;Ehemaliges Mitglied;Nein;10;Alt;USD;;',
      'zoe@example.com;Zoe;;Ja;;Alt;CHF;;',
      'finn@example.com;Finn;;;0,00;Gast;;;',
    ].join('\r'),
  );
  expect(file).toEqual({
    members: [
      { email: 'lea@example.com', name: 'Lea; B', tier: 'crew', since: '2024-02-29' },
      { email: 'ben@example.com', name: 'Ben', tier: 'crew', since: null },
    ],
    tiers: [{ key: 'crew', name: 'Crew', amount_minor: 550, currency: 'CHF' }],
  });
  expect(read('Email,Name\nlea@example.com,"offen')).toEqual({ problem: 'not_csv' });
});

it('schlägt bei gemischten Währungen nur einen tatsächlich gezahlten Preis vor', () => {
  const text = [
    '\uFEFFEmail\tTier\tPledge Amount\tCurrency',
    'a@example.com\tClub\t9\tUSD',
    'b@example.com\tClub\t9\tEUR',
    'c@example.com\tClub\t7\tCHF',
    'd@example.com\tClub\t7\tCHF',
  ].join('\r\n');
  const bytes = Uint8Array.from([...text].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8]));
  expect(readPatreonFile(bytes)).toMatchObject({
    tiers: [{ name: 'Club', amount_minor: 700, currency: 'CHF' }],
  });
});
