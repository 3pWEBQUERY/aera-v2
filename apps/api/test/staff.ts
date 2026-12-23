import { expect } from 'vitest';
import { totpFrom, type Harness } from './harness';

let count = 0;

/** Person mit Rolle und bestätigtem zweitem Faktor. */
export async function signInStaff(h: Harness, role: 'admin' | 'moderator', { factor = true } = {}) {
  const client = await h.signIn(`team${++count}@example.com`);
  if (factor) {
    const setup = (await client.request('POST', '/v1/me/mfa')).json();
    const response = await client.request('POST', '/v1/me/mfa/confirm', {
      code: totpFrom(setup.otpauth_url)(),
    });
    expect(response.statusCode).toBe(200);
  }
  await h.db.platform_roles.create({ data: { user_id: client.user.id, role } });
  return client;
}
