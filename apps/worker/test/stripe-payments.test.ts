import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createPayments, type Payments } from '../src/payments';

/** Mehr Ebenen liefert Stripe nicht auf einmal, sondern lehnt die Anfrage ab. */
const MAX_LEVELS = 4;
const answers: Record<string, object> = {
  '/v1/invoices/in_1': {
    id: 'in_1',
    attempt_count: 0,
    next_payment_attempt: null,
    parent: { subscription_details: { subscription: 'sub_1' } },
  },
  '/v1/invoice_payments': {
    object: 'list',
    data: [
      {
        payment: {
          type: 'payment_intent',
          payment_intent: {
            id: 'pi_1',
            object: 'payment_intent',
            status: 'succeeded',
            latest_charge: 'py_1',
          },
        },
      },
    ],
  },
  '/v1/charges/py_1': {
    id: 'py_1',
    object: 'charge',
    amount: 14900,
    currency: 'chf',
    created: 1798145733,
    outcome: { risk_level: 'normal' },
    payment_method_details: { type: 'twint', twint: {} },
    balance_transaction: { id: 'txn_1', currency: 'chf', fee: 313, exchange_rate: null },
  },
};

let server: Server;
let payments: Payments;
beforeAll(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url!, 'http://stripe');
    const deep = [...url.searchParams].find(
      ([key, path]) => key.startsWith('expand') && path.split('.').length > MAX_LEVELS,
    );
    const found = !deep && answers[url.pathname];
    response
      .writeHead(found ? 200 : 400, { 'content-type': 'application/json' })
      .end(JSON.stringify(found || { error: { type: 'invalid_request_error', message: request.url } }));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  payments = createPayments({ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_API_URL: `http://127.0.0.1:${port}` })!;
});
afterAll(() => server.close());

it('liest zu einer bezahlten Rechnung die Belastung samt Gebühr von Stripe', async () => {
  expect(await payments.invoice('in_1')).toEqual({
    subscription: 'sub_1',
    attempts: 0,
    nextAttemptAt: null,
    charge: {
      id: 'py_1',
      method: 'twint',
      currency: 'CHF',
      amount: 14900,
      riskLevel: 'normal',
      paidAt: new Date(1798145733_000),
      costs: { processingFee: 313, settlementCurrency: 'CHF', settlementRate: 1 },
    },
  });
});
