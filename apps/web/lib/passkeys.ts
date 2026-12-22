import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  WebAuthnError,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { api, ApiError } from './api';
import type { Passkey, User } from './types';

interface Challenge<T> {
  challenge_id: string;
  public_key: T;
}

async function ask<T>(prompt: () => Promise<T>): Promise<T> {
  if (!browserSupportsWebAuthn()) throw new ApiError(0, 'passkey_unsupported');
  try {
    return await prompt();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof WebAuthnError && err.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') {
      throw new ApiError(0, 'passkey_exists');
    }
    throw new ApiError(0, 'passkey_cancelled');
  }
}

export async function signInWithPasskey() {
  const { challenge_id, public_key } = await api<Challenge<PublicKeyCredentialRequestOptionsJSON>>(
    'POST',
    '/auth/passkeys/challenge',
  );
  const credential = await ask(() => startAuthentication({ optionsJSON: public_key }));
  return api<User>('POST', '/auth/passkeys/verify', { challenge_id, credential });
}

export async function createPasskey(label: string) {
  const { challenge_id, public_key } = await api<Challenge<PublicKeyCredentialCreationOptionsJSON>>(
    'POST',
    '/me/passkeys/challenge',
  );
  const credential = await ask(() => startRegistration({ optionsJSON: public_key }));
  return api<Passkey>('POST', '/me/passkeys', { challenge_id, credential, label });
}
