import { stripeConnection } from '@aera/core/env';
import Stripe from 'stripe';
import type { Env } from '../env';

export interface IdentityCheck {
  /** Beginnt die Ausweisprüfung oder setzt eine begonnene fort. Ohne `url` läuft die Prüfung bereits. */
  start(input: {
    consentId: string;
    reference: string | null;
    returnUrl: string;
  }): Promise<{ reference: string; url: string | null }>;
}

/** Ausweisprüfung mit Stripe Identity. Das Ergebnis kommt per Webhook. */
export function createIdentityCheck(env: Env): IdentityCheck | null {
  if (!env.STRIPE_SECRET_KEY) return null;
  const { verificationSessions } = new Stripe(env.STRIPE_SECRET_KEY, {
    ...stripeConnection(env),
    timeout: 10_000,
  }).identity;
  return {
    async start({ consentId, reference, returnUrl }) {
      if (reference) {
        const session = await verificationSessions.retrieve(reference);
        if (session.status !== 'canceled') return { reference, url: session.url };
      }
      const session = await verificationSessions.create({
        type: 'document',
        options: { document: { require_matching_selfie: true } },
        metadata: { guardian_consent_id: consentId },
        return_url: returnUrl,
      });
      return { reference: session.id, url: session.url };
    },
  };
}
