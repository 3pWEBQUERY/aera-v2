import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, it } from 'vitest';
import { createBilling } from '../src/lib/billing';
import type { Env } from '../src/env';

it('sendet native Sitzungen über das Stripe-SDK ohne eingebettetes Formular oder Zahlungsdaten im Rücksprung', async () => {
  const calls: URLSearchParams[] = [];
  const back = 'https://ovateo.example/v1/desktop/payment-return';
  let sessionReturn = back;
  let target = 'https://checkout.stripe.com/c/pay/cs_test_123';
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const bytes of req) body += bytes;
    const fields = new URLSearchParams(body);
    calls.push(fields);
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        id: 'cs_test_123',
        url: target,
        status: 'open',
        success_url: fields.get('success_url') ?? sessionReturn,
        cancel_url: fields.get('cancel_url') ?? sessionReturn,
        ui_mode: fields.get('ui_mode') ?? 'hosted_page',
        client_secret: 'cs_example_secret',
      }),
    );
  });
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;
    const billing = createBilling({
      STRIPE_SECRET_KEY: 'sk_test_local',
      STRIPE_API_URL: 'http://127.0.0.1:' + port,
      WEB_ORIGIN: 'https://ovateo.example',
    } as Env)!;
    const input = {
      reference: { order_id: 'order' },
      customer: 'cus_local',
      currency: 'CHF',
      methods: ['card' as const],
      returnUrl: 'https://ovateo.example/thanks',
      kind: 'once',
      label: 'Buch',
      amount: 1500,
    } as const;
    const purchase = { ...input, methods: [...input.methods] };
    const hosted = await billing.startCheckout({ ...purchase, hosted: true });
    expect(hosted).toEqual({ id: 'cs_test_123', url: target, clientSecret: null });
    expect(calls[0]!.get('mode')).toBe('payment');
    expect(calls[0]!.get('payment_intent_data[metadata][order_id]')).toBe('order');
    await billing.startCheckout({
      ...purchase,
      kind: 'recurring',
      reference: { subscription_id: 'sub' },
      stripePrice: 'price',
      hosted: true,
    });
    expect(calls[1]!.get('subscription_data[metadata][subscription_id]')).toBe('sub');
    await billing.hostedSetup({
      userId: 'u1',
      customer: 'cus_local',
      currency: 'CHF',
      type: 'card',
      key: 'local-request',
    });
    expect(calls[2]!.get('mode')).toBe('setup');
    expect(calls[2]!.get('setup_intent_data[metadata][user_id]')).toBe('u1');
    expect(calls[2]!.get('setup_intent_data[metadata][currency]')).toBe('CHF');
    for (const call of calls) {
      expect(call.get('ui_mode')).toBe('hosted_page');
      expect(call.get('return_url')).toBeNull();
      expect(call.get('success_url')).toBe('https://ovateo.example/v1/desktop/payment-return');
      expect(call.get('cancel_url')).toBe(call.get('success_url'));
    }
    expect(await billing.hostedURL('cs_test_123')).toBe(target);
    expect(await billing.clientSecret('cs_test_123')).toBeNull();
    expect(await billing.hostedURL('cs_test_123', 'windows')).toBeNull();
    for (const client of ['windows', 'ios'] as const) {
      const native = await billing.startCheckout({ ...purchase, hosted: client });
      expect(native).toEqual({ id: 'cs_test_123', url: target, clientSecret: null });
      sessionReturn = back + '?platform=' + client;
      const fields = calls.at(-1)!;
      expect(fields.get('success_url')).toBe(sessionReturn);
      expect(fields.get('cancel_url')).toBe(sessionReturn);
      expect(fields.get('return_url')).toBeNull();
      expect(await billing.hostedURL('cs_test_123', client)).toBe(target);
      expect(await billing.hostedURL('cs_test_123')).toBeNull();
    }
    await billing.hostedSetup({
      userId: 'u1',
      customer: 'cus_local',
      currency: 'CHF',
      type: 'card',
      key: 'windows-request',
      client: 'windows',
    });
    expect(calls.at(-1)!.get('success_url')).toBe(back + '?platform=windows');
    expect(calls.at(-1)!.get('cancel_url')).toBe(back + '?platform=windows');
    sessionReturn = back;
    const embedded = await billing.startCheckout(purchase);
    expect(embedded).toEqual({ id: 'cs_test_123', clientSecret: 'cs_example_secret' });
    expect(calls.at(-1)!.get('ui_mode')).toBe('elements');
    expect(calls.at(-1)!.get('return_url')).toBe(input.returnUrl);
    target = 'https://checkout.stripe.com.invalid/c/pay/cs_test';
    await expect(billing.hostedURL('cs_test_123')).rejects.toThrow();
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
