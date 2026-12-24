import { expect, it } from 'vitest';
import { missingDetails } from './payout-requirements';

it('nennt fehlende Angaben in Worten und jede nur einmal', () => {
  expect(
    missingDetails(
      [
        'something.new',
        'identity.individual.address.line1',
        'identity.individual.address.city',
        'identity.individual.documents.primary_verification',
        'configuration.recipient.default_outbound_destination',
        'inquiry.identity_document',
      ],
      'de',
    ),
  ).toEqual([
    'Adresse',
    'Ausweis',
    'Bankverbindung',
    'Antwort auf eine Rückfrage von Stripe',
    'weitere Angaben',
  ]);
  expect(missingDetails([], 'en')).toEqual([]);
});
