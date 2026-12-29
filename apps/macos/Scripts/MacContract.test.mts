// An ephemeral loopback adapter lets the Swift test bundle exercise the real Fastify handlers,
// their OpenAPI response checks and PostgreSQL. Test cookies never leave the harness.
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createWriteStream, mkdirSync } from 'node:fs';
import { it, expect } from 'vitest';
import { completeOrder } from '../../../packages/db/src/purchases';
import { createHarness, createFakeBilling } from '../../api/test/harness';
import { creator, fan } from '../../api/test/fans';

it('checks the native flows against an isolated copy of the web API', async () => {
  const mac = process.env.OVATEO_SWIFT_ROOT;
  if (
    !mac ||
    process.env.OVATEO_TEST_ISOLATED !== 'yes' ||
    !process.env.TEST_REDIS_URL?.includes('@127.0.0.1:') ||
    !process.env.TEST_DATABASE_URL?.includes('@127.0.0.1:')
  )
    throw Error('Use Scripts/isolated-tests.sh --mac');
  const { billing, state } = createFakeBilling();
  const h = await createHarness({ billing });
  const token = randomUUID();
  const failures: string[] = [];
  const calls: Record<string, number> = {};
  const owner = await creator(h);
  const buyer = await fan(h);
  const editor = await fan(h, 'Redaktion');
  const visitor = h.browser();
  const clients = { owner, buyer, editor, visitor };
  const id = owner.id;
  const db = h.db;
  let order = '';
  const http = createServer(async (req, res) => {
    const who = String(req.headers['x-test-user']);
    if (req.headers['x-test-run'] !== token || !Object.hasOwn(clients, who)) return res.writeHead(403).end();
    const path = req.url ?? '';
    try {
      if (path === '/fixture' && req.method === 'GET')
        return res.end(JSON.stringify({ creator_id: id, handle: owner.handle, post_id: owner.postId }));
      if (path === '/complete' && order && who === 'buyer' && req.method === 'POST') {
        await db.$transaction((tx) => completeOrder(tx, order, new Date()));
        return res.writeHead(204).end();
      }
      if (!path.startsWith('/v1/')) return res.writeHead(404).end();
      let body = '';
      for await (const part of req) body += part;
      const client = clients[who as keyof typeof clients];
      const key = req.headers['idempotency-key'];
      const response = await client.request(
        req.method as Parameters<typeof client.request>[0],
        path,
        body ? JSON.parse(body) : undefined,
        typeof key === 'string' ? { 'idempotency-key': key } : {},
      );
      if (who === 'buyer' && path === '/v1/checkout' && response.statusCode === 201)
        order = response.json().order_id;
      calls[who] = (calls[who] ?? 0) + 1;
      if (response.statusCode >= 400)
        console.log(
          who,
          req.method,
          path.split('?')[0]?.replace(/\/[0-9a-f-]{36}/g, '/:id'),
          response.statusCode,
          response.json().code,
        );
      res.writeHead(response.statusCode, { 'Content-Type': 'application/json' }).end(response.rawPayload);
    } catch (e) {
      failures.push(String(e).slice(0, 500));
      res.writeHead(500).end('{}');
    }
  });
  try {
    await db.creator_features.create({ data: { creator_id: id, feature: 'stream_tools', enabled: true } });
    await db.creator_plans.create({
      data: { creator_id: id, plan_code: 'pro', status: 'active', stripe_subscription_id: 'sub_suite' },
    });
    await db.pages.create({ data: { creator_id: id, kind: 'home' } });
    await db.payout_accounts.create({
      data: {
        creator_id: id,
        stripe_account_id: 'acct_suite',
        account_type: 'express',
        country: 'CH',
        payout_currency: 'CHF',
        payouts_enabled: true,
      },
    });
    await db.creators.update({ where: { id }, data: { bio: 'Atelier für den lokalen Übersetzungstest' } });
    await db.post_access_rules.updateMany({ where: { post_id: owner.postId }, data: { kind: 'purchase' } });
    await db.prices.create({
      data: {
        creator_id: id,
        post_id: owner.postId,
        amount_minor: 450,
        currency: 'CHF',
        billing_interval: 'once',
        model: 'fixed',
      },
    });
    expect(
      (await owner.request('POST', '/v1/team/members', { email: editor.user.email, roles: ['editorial'] }))
        .statusCode,
    ).toBe(201);
    await db.sessions.updateMany({
      where: { user_id: editor.user.id },
      data: { mfa_verified_at: new Date() },
    });
    http.listen(0, '127.0.0.1');
    await once(http, 'listening');
    const address = http.address();
    if (!address || typeof address === 'string') throw Error('Missing local socket');
    const env = {
      ...process.env,
      TEST_RUNNER_OVATEO_TEST_HOST: '1',
      TEST_RUNNER_OVATEO_CONTRACT: address.port + '-' + token,
    };
    delete env.TEST_REDIS_URL;
    delete env.TEST_DATABASE_URL;
    const args = [
      '-project',
      'Ovateo.xcodeproj',
      '-scheme',
      'Ovateo',
      '-destination',
      'platform=macOS,arch=arm64',
      '-derivedDataPath',
      process.env.OVATEO_DERIVED_DATA ??
        join(process.env.HOME!, 'Library/Caches/com.ovateo.macos-build/DerivedData'),
      '-jobs',
      '1',
      '-onlyUsePackageVersionsFromResolvedFile',
      'SWIFT_EMIT_LOC_STRINGS=YES',
    ];
    if (process.env.OVATEO_CHECK_ALL === '1') {
      Object.assign(env, { TEST_RUNNER_OVATEO_CREATOR_PREVIEWS: '1', TEST_RUNNER_OVATEO_LIVE: '1' });
    } else args.push('-only-testing:OvateoTests/BackendContractTests');
    mkdirSync(join(mac, 'dist'), { recursive: true });
    const log = createWriteStream(join(mac, 'dist/contract-xcode.log'));
    const child = spawn('xcodebuild', [...args, 'test'], { cwd: mac, env, timeout: 600000 });
    child.stdout.pipe(log, { end: false });
    child.stderr.pipe(log, { end: false });
    const [result] = await once(child, 'close');
    log.end();
    console.log('Native requests', calls, 'Stripe test checkouts', state.checkouts.size);
    expect(failures).toEqual([]);
    expect(result, 'See dist/contract-xcode.log').toBe(0);
    for (const user of Object.keys(clients)) expect(calls[user] ?? 0).toBeGreaterThan(0);
    expect(state.checkouts.size).toBe(1);
    expect(await db.creator_members.count({ where: { creator_id: id } })).toBe(0);
  } finally {
    http.closeAllConnections();
    http.close();
    await h.close();
  }
}, 650000);
