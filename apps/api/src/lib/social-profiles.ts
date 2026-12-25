import { createHash } from 'node:crypto';
import { profileUrl, type ProfileNetwork } from '@aera/core/link-page';
import { z } from 'zod';
import type { Env } from '../env';

const providers = {
  instagram: {
    authorize: 'https://www.instagram.com/oauth/authorize',
    token: 'https://api.instagram.com/oauth/access_token',
    me: 'https://graph.instagram.com/v24.0/me?fields=username',
    scope: 'instagram_business_basic',
  },
  x: {
    authorize: 'https://x.com/i/oauth2/authorize',
    token: 'https://api.x.com/2/oauth2/token',
    me: 'https://api.x.com/2/users/me',
    scope: 'tweet.read users.read',
  },
  facebook: {
    authorize: 'https://www.facebook.com/v24.0/dialog/oauth',
    token: 'https://graph.facebook.com/v24.0/oauth/access_token',
    me: 'https://graph.facebook.com/v24.0/me?fields=link',
    scope: 'public_profile,user_link',
  },
  tiktok: {
    authorize: 'https://www.tiktok.com/v2/auth/authorize/',
    token: 'https://open.tiktokapis.com/v2/oauth/token/',
    me: 'https://open.tiktokapis.com/v2/user/info/?fields=username',
    scope: 'user.info.basic,user.info.profile',
  },
};

async function json(url: string, init: RequestInit): Promise<unknown> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10000), redirect: 'error' });
  if (!res.ok) throw new Error('Profil nicht verfügbar');
  return res.json();
}

/** Einmaliger Import der öffentlichen Profiladresse. Kein Hintergrundzugriff und keine Tokenablage. */
export function profileClient(env: Env, network: ProfileNetwork) {
  const [id, secret] = {
    instagram: [env.INSTAGRAM_CLIENT_ID, env.INSTAGRAM_CLIENT_SECRET],
    x: [env.X_CLIENT_ID, env.X_CLIENT_SECRET],
    facebook: [env.FACEBOOK_CLIENT_ID, env.FACEBOOK_CLIENT_SECRET],
    tiktok: [env.TIKTOK_CLIENT_KEY, env.TIKTOK_CLIENT_SECRET],
  }[network];
  if (!id || !secret) return null;
  const provider = providers[network];
  const redirect_uri = env.WEB_ORIGIN + '/v1/social-profiles/' + network + '/callback';
  const client = network === 'tiktok' ? 'client_key' : 'client_id';
  return {
    authorize(state: string, verifier: string) {
      const params = new URLSearchParams({
        [client]: id,
        redirect_uri,
        scope: provider.scope,
        response_type: 'code',
        state,
      });
      if (network === 'x') {
        params.set('code_challenge_method', 'S256');
        params.set('code_challenge', createHash('sha256').update(verifier).digest('base64url'));
      }
      return provider.authorize + '?' + params;
    },
    async profile(code: string, verifier: string) {
      const fields = new URLSearchParams({
        [client]: id,
        grant_type: 'authorization_code',
        redirect_uri,
        code,
      });
      const headers = new Headers();
      if (network === 'x') {
        headers.set('Authorization', 'Basic ' + Buffer.from(id + ':' + secret).toString('base64'));
        fields.set('code_verifier', verifier);
      } else fields.set('client_secret', secret);
      const body = network === 'instagram' ? new FormData() : fields;
      if (body instanceof FormData) fields.forEach((v, k) => body.set(k, v));
      const token = await json(provider.token, { method: 'POST', headers, body });
      const { access_token } = z.object({ access_token: z.string().min(1) }).parse(token);
      const me = await json(provider.me, { headers: { Authorization: 'Bearer ' + access_token } });
      const user = z.object({ username: z.string() });
      const value =
        network === 'x'
          ? z.object({ data: user }).parse(me).data.username
          : network === 'tiktok'
            ? z.object({ data: z.object({ user }) }).parse(me).data.user.username
            : network === 'facebook'
              ? z.object({ link: z.url() }).parse(me).link
              : user.parse(me).username;
      const url = profileUrl(network, value);
      if (!url) throw new Error('Keine gültige Profiladresse');
      return { network, url };
    },
  };
}
