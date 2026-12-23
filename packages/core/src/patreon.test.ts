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
