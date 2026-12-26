import { createHash } from 'node:crypto';
import { APPLE_IOS_CLIENT_ID, APPLE_IOS_TOKEN_PREFIX, createApple, type Apple } from '@aera/core/apple';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import type { Env } from '../env';

export const providerName = z.enum(['apple', 'google']);
export type ProviderName = z.infer<typeof providerName>;

export interface OAuthIdentity {
  subject: string;
  email: string | null;
  /**
   * Der Anbieter betreibt das Postfach selbst. Nur dann belegt seine Angabe den Besitz der Adresse von heute;
   * sonst könnte ein altes Google-Konto die Adresse einer anderen Person tragen.
   */
  ownsMailbox: boolean;
  /** Nur von Apple: hebt die Verbindung später wieder auf. */
  refreshToken: string | null;
}

/** Meldung von Apple, dass jemand die Verbindung getrennt oder sein Apple-Konto gelöscht hat. */
export interface AppleNotice {
  type: string;
  subject: string;
}

interface AuthorizeInput {
  state: string;
  nonce: string;
  verifier: string;
}

export interface OAuthProvider {
  /** Apple schickt das Ergebnis als Formular von seiner eigenen Seite aus. */
  formPost: boolean;
  authorizeUrl(input: AuthorizeInput): string;
  exchange(input: { code: string; nonce: string; verifier: string }): Promise<OAuthIdentity>;
}
export type OAuthProviders = Partial<Record<ProviderName, OAuthProvider>> & {
  appleNative?: Pick<OAuthProvider, 'exchange'>;
  appleAccess?: Apple & { readNotice(payload: string): Promise<AppleNotice> };
};

interface Endpoints {
  issuer: string;
  authorize: string;
  token: string;
  jwks: string;
  revoke?: string;
}
const GOOGLE: Endpoints = {
  issuer: 'https://accounts.google.com',
  authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  jwks: 'https://www.googleapis.com/oauth2/v3/certs',
};
const APPLE: Endpoints = {
  issuer: 'https://appleid.apple.com',
  authorize: 'https://appleid.apple.com/auth/authorize',
  token: 'https://appleid.apple.com/auth/token',
  jwks: 'https://appleid.apple.com/auth/keys',
};
const APPLE_MAIL = ['@icloud.com', '@me.com', '@mac.com', '@privaterelay.appleid.com'];

const claimsSchema = z.object({
  sub: z.string().min(1),
  nonce: z.string(),
  email: z.email().optional(),
  // Apple liefert den Wert je nach Fall als Text.
  email_verified: z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]).optional(),
  hd: z.string().optional(),
});
type Claims = z.infer<typeof claimsSchema>;

const noticeEvents = z.object({ type: z.string(), sub: z.string().min(1) });
const noticeSchema = z.object({
  // Die Dokumentation zeigt ein Objekt, verschickt wird es auch als Text.
  events: z.union([
    noticeEvents,
    z
      .string()
      .transform((text, ctx) => {
        try {
          return JSON.parse(text) as unknown;
        } catch {
          ctx.addIssue('kein JSON');
          return z.NEVER;
        }
      })
      .pipe(noticeEvents),
  ]),
});

function createProvider(options: {
  endpoints: Endpoints;
  clientId: string;
  redirectUri: string | null;
  scope: string;
  formPost: boolean;
  pkce: boolean;
  clientSecret(): string;
  /** Der Anbieter gibt ein Token heraus, das wir zum Widerrufen behalten. */
  keepsToken?: boolean;
  ownsMailbox(email: string, claims: Claims): boolean;
}): OAuthProvider {
  const { endpoints, clientId, redirectUri } = options;
  const jwks = createRemoteJWKSet(new URL(endpoints.jwks));
  return {
    formPost: options.formPost,
    authorizeUrl({ state, nonce, verifier }) {
      if (!redirectUri) throw new Error('Native Anmeldung ohne Weiterleitung');
      const url = new URL(endpoints.authorize);
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: options.scope,
        state,
        nonce,
        ...(options.formPost && { response_mode: 'form_post' }),
        ...(options.pkce && {
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
          code_challenge_method: 'S256',
        }),
      }).toString();
      return url.href;
    },
    async exchange({ code, nonce, verifier }) {
      const response = await fetch(endpoints.token, {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          ...(redirectUri && { redirect_uri: redirectUri }),
          client_id: clientId,
          client_secret: options.clientSecret(),
          ...(options.pkce && { code_verifier: verifier }),
        }),
      });
      if (!response.ok) throw new Error(`Token-Abruf bei ${endpoints.issuer} ergab ${response.status}`);
      const { id_token, refresh_token } = z
        .object({ id_token: z.string(), refresh_token: z.string().optional() })
        .parse(await response.json());
      const { payload } = await jwtVerify(id_token, jwks, { issuer: endpoints.issuer, audience: clientId });
      const claims = claimsSchema.parse(payload);
      if (claims.nonce !== nonce) throw new Error('nonce stimmt nicht überein');
      const email = claims.email_verified && claims.email ? claims.email.toLowerCase() : null;
      return {
        subject: claims.sub,
        email,
        ownsMailbox: email !== null && options.ownsMailbox(email, claims),
        refreshToken: (options.keepsToken && refresh_token) || null,
      };
    },
  };
}

export function createOAuthProviders(
  env: Env,
  endpoints: { google?: Endpoints; apple?: Endpoints } = {},
): OAuthProviders {
  const providers: OAuthProviders = {};
  const redirectUri = (name: ProviderName) => `${env.WEB_ORIGIN}/v1/auth/oauth/${name}/callback`;

  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = env;
  if (GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET) {
    providers.google = createProvider({
      endpoints: endpoints.google ?? GOOGLE,
      clientId: GOOGLE_CLIENT_ID,
      redirectUri: redirectUri('google'),
      scope: 'openid email',
      formPost: false,
      pkce: true,
      clientSecret: () => GOOGLE_CLIENT_SECRET,
      ownsMailbox: (email, claims) => email.endsWith('@gmail.com') || claims.hd !== undefined,
    });
  }

  const appleEndpoints = endpoints.apple ?? APPLE;
  const apple = createApple(env, appleEndpoints.revoke);
  if (apple) {
    const jwks = createRemoteJWKSet(new URL(appleEndpoints.jwks));
    providers.apple = createProvider({
      endpoints: appleEndpoints,
      clientId: apple.clientId,
      redirectUri: redirectUri('apple'),
      scope: 'email',
      formPost: true,
      pkce: false,
      clientSecret: apple.clientSecret,
      keepsToken: true,
      ownsMailbox: (email) => APPLE_MAIL.some((domain) => email.endsWith(domain)),
    });
    const native = createProvider({
      endpoints: appleEndpoints,
      clientId: APPLE_IOS_CLIENT_ID,
      redirectUri: null,
      scope: 'email',
      formPost: false,
      pkce: false,
      clientSecret: () => apple.clientSecret(APPLE_IOS_CLIENT_ID),
      keepsToken: true,
      ownsMailbox: (email) => APPLE_MAIL.some((domain) => email.endsWith(domain)),
    });
    providers.appleNative = {
      async exchange(input) {
        const identity = await native.exchange(input);
        if (identity.refreshToken) identity.refreshToken = APPLE_IOS_TOKEN_PREFIX + identity.refreshToken;
        return identity;
      },
    };
    providers.appleAccess = {
      ...apple,
      async readNotice(token) {
        const { payload } = await jwtVerify(token, jwks, {
          issuer: appleEndpoints.issuer,
          audience: [apple.clientId, APPLE_IOS_CLIENT_ID],
        });
        const { type, sub } = noticeSchema.parse(payload).events;
        return { type, subject: sub };
      },
    };
  }
  return providers;
}
