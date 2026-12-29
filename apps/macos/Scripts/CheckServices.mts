// Read-only check for the public services used by a distributed Mac build.
// Use the same fixed origin as the app. No accounts, cookies, redirects or orders.
import { readdirSync } from 'node:fs';

const site = 'https://ovateo.com';
const app = 'CY2659G6Q3.com.ovateo.mac';
let unavailable = 0;
async function probe(label: string, verify: () => Promise<boolean>) {
  try {
    if (await verify()) {
      console.log('OK', label);
      return;
    }
  } catch (problem) {
    if (problem instanceof Error) console.log(label, problem.message);
  }
  unavailable++;
  console.error('OFFEN', label);
}

async function request(path: string, method: 'GET' | 'HEAD' = 'GET') {
  const response = await fetch(site + path, {
    method,
    credentials: 'omit',
    redirect: 'manual',
    signal: AbortSignal.timeout(12000),
  });
  if (response.status >= 400) {
    await response.body?.cancel();
    throw new Error('HTTP ' + response.status);
  }
  return response;
}

await probe('Anmelden mit Apple und Google', async () => {
  const response = await request('/v1/auth/providers');
  const providers = (await response.json()) as { apple?: boolean; google?: boolean };
  return response.status === 200 && providers.apple === true && providers.google === true;
});

for (const path of [
  '/v1/sponsoring?page=1',
  '/v1/sponsoring/packages?currency=CHF&order=price&page=1',
  '/v1/sponsoring/campaigns?sort=deadline&page=1',
]) {
  await probe(path.split('?')[0]!, async () => {
    const response = await request(path);
    const data = (await response.json()) as { items?: unknown; more?: unknown };
    return response.status === 200 && Array.isArray(data.items) && typeof data.more === 'boolean';
  });
}

await probe('Videohilfe', async () => {
  const files = readdirSync('../web/public/tutorials').filter((file) => file.endsWith('.mp4'));
  if (!files.length) return false;
  for (const file of files) {
    const response = await request('/tutorials/' + encodeURIComponent(file), 'HEAD');
    if (response.status !== 200 || response.headers.get('content-type')?.split(';')[0] !== 'video/mp4') {
      throw new Error(file);
    }
  }
  console.log(files.length, 'Videodateien');
  return true;
});
async function association(response: Response) {
  if (response.status !== 200 || response.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    await response.body?.cancel();
    return false;
  }
  const data = (await response.json()) as {
    webcredentials?: { apps?: string[] };
    applinks?: {
      details?: Array<{ appIDs?: string[]; components?: Array<{ '/': string; exclude?: boolean }> }>;
    };
  };
  const paths = data.applinks?.details?.find((entry) => entry.appIDs?.includes(app))?.components ?? [];
  return (
    data.webcredentials?.apps?.includes(app) === true &&
    ['/anmelden/link', '/studio/*', '/hilfe/*', '/c/*'].every((name) =>
      paths.some((path) => path['/'] === name && !path.exclude),
    )
  );
}
await probe('Mac-Domainfreigabe', async () =>
  association(await request('/.well-known/apple-app-site-association')),
);
await probe('Mac-Domainfreigabe bei Apple', async () =>
  association(
    await fetch('https://app-site-association.cdn-apple.com/a/v1/ovateo.com', {
      credentials: 'omit',
      redirect: 'manual',
      signal: AbortSignal.timeout(12000),
    }),
  ),
);
await probe('Rücksprung von Stripe', async () => {
  const response = await request('/v1/desktop/payment-return');
  await response.body?.cancel();
  return (
    [302, 303].includes(response.status) &&
    response.headers.get('location') === 'com.ovateo.mac://payment/return'
  );
});
process.exitCode = unavailable ? 1 : 0;
