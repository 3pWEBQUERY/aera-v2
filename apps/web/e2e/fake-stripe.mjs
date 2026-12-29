// Nachbildung von Stripe für die Browser-Tests. API und Worker sprechen mit ihr über den echten Client; so prüfen die
// Tests auch die Anfragen. Bezahlt wird über POST /test/pay, danach gehen die Ereignisse signiert an die API.
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';

const { PORT, STRIPE_WEBHOOK_SECRET, API_INTERNAL_URL } = process.env;
const now = () => Math.floor(Date.now() / 1000);
let count = 0;
const run = now().toString(36);
const objects = new Map();
const save = (prefix, data) => {
  const id = `${prefix}_${run}_${++count}`;
  const object = { id, ...data };
  objects.set(id, object);
  return object;
};
class Refused extends Error {}
const find = (id) => objects.get(id) ?? fail(`${id} gibt es nicht`);
const fail = (message) => {
  throw new Refused(message);
};
/** Fehlt eine Angabe, lehnt auch Stripe ab. */
const need = (body, ...keys) => {
  for (const key of keys) if (!body[key]) fail(`${key} fehlt`);
};
/** Tiefer verschachtelte Angaben liefert Stripe nicht auf einmal. */
const checkExpand = (body) => {
  for (const [key, path] of Object.entries(body))
    if (key.startsWith('expand') && String(path).split('.').length > 4)
      fail(`You cannot expand more than 4 levels of a property. Property: ${path}`);
};
const metadata = (body, prefix = 'metadata') =>
  Object.fromEntries(
    Object.entries(body).flatMap(([key, value]) =>
      key.startsWith(`${prefix}[`) ? [[key.slice(prefix.length + 1, -1), value]] : [],
    ),
  );

async function notify(type, object) {
  const payload = JSON.stringify({ id: `evt_${run}_${++count}`, object: 'event', type, data: { object } });
  const time = now();
  const signature = createHmac('sha256', STRIPE_WEBHOOK_SECRET).update(`${time}.${payload}`).digest('hex');
  const response = await fetch(`${API_INTERNAL_URL}/webhooks/stripe`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'stripe-signature': `t=${time},v1=${signature}` },
    body: payload,
  });
  if (!response.ok) throw new Error(`Die API lehnt ${type} ab: ${response.status}`);
}

function pay(amount, currency, type) {
  const fee = Math.round(amount * 0.029) + 30;
  const charge = save('ch', {
    object: 'charge',
    amount,
    currency,
    created: now(),
    outcome: { risk_level: 'normal' },
    payment_method_details: { type, card: type === 'card' ? { brand: 'visa', last4: '4242' } : undefined },
    balance_transaction: { id: 'txn', object: 'balance_transaction', fee, currency, exchange_rate: null },
  });
  return save('pi', { object: 'payment_intent', status: 'succeeded', latest_charge: charge });
}
function subscribe({ price, method, meta, coupon, trial }) {
  const { unit_amount, currency } = find(price);
  const subscription = save('sub', {
    object: 'subscription',
    status: trial ? 'trialing' : 'active',
    metadata: meta,
    cancel_at_period_end: false,
    canceled_at: null,
    ended_at: null,
    default_payment_method: method,
    items: {
      data: [
        {
          id: `si_${run}_${++count}`,
          price: find(price),
          current_period_start: now(),
          current_period_end: now() + (trial ? Number(trial) : 30) * 24 * 3600,
        },
      ],
    },
  });
  const invoice = save('in', {
    object: 'invoice',
    parent: { subscription_details: { subscription: subscription.id } },
    created: now(),
    status_transitions: { paid_at: now() },
    amount_paid: trial ? 0 : unit_amount,
    currency,
    invoice_pdf: 'https://stripe.example/rechnung.pdf',
    // Eine Rechnung über null hat keine Zahlung.
    intent: trial
      ? null
      : pay(
          coupon ? unit_amount - Math.round((unit_amount * find(coupon).percent_off) / 100) : unit_amount,
          currency,
          method.type,
        ),
  });
  return { subscription, invoice };
}
const announce = async ({ subscription, invoice }) => {
  await notify('customer.subscription.created', subscription);
  await notify('invoice.paid', { id: invoice.id });
};

const routes = [
  [
    'POST',
    /^\/v1\/customers$/,
    (body) => {
      need(body, 'email', 'preferred_locales[0]');
      return save('cus', { object: 'customer', preferred_locales: [body['preferred_locales[0]']] });
    },
  ],
  [
    'POST',
    /^\/v1\/customers\/(\w+)$/,
    (body, id) => {
      need(body, 'preferred_locales[0]');
      return Object.assign(find(id), { preferred_locales: [body['preferred_locales[0]']] });
    },
  ],
  [
    'POST',
    /^\/v1\/prices$/,
    (body) => {
      need(body, 'currency', 'unit_amount', 'recurring[interval]', 'product_data[name]');
      return save('price', {
        object: 'price',
        unit_amount: Number(body.unit_amount),
        currency: body.currency,
        metadata: metadata(body),
      });
    },
  ],
  [
    'POST',
    /^\/v1\/coupons$/,
    (body) => {
      need(body, 'percent_off', 'duration_in_months');
      return save('coupon', { object: 'coupon', percent_off: Number(body.percent_off) });
    },
  ],
  ['POST', /^\/v1\/payment_method_domains$/, (body) => (need(body, 'domain_name'), save('pmd', {}))],
  [
    'POST',
    /^\/v1\/checkout\/sessions$/,
    (body) => {
      need(body, 'customer', 'return_url', 'allowed_payment_method_types[0]', 'line_items[0][quantity]');
      if (body.ui_mode !== 'elements') fail('ui_mode');
      if (Number(body.expires_at) < now() + 30 * 60) fail('expires_at ist zu früh');
      if (body.mode === 'subscription') find(body['line_items[0][price]']);
      const session = save('cs', {
        object: 'checkout.session',
        ui_mode: body.ui_mode,
        status: 'open',
        payment_status: 'unpaid',
        metadata: metadata(body),
        payment_intent: null,
        subscription: null,
        body,
      });
      session.client_secret = `${session.id}_secret_test`;
      return session;
    },
  ],
  ['GET', /^\/v1\/checkout\/sessions\/(\w+)$/, (_body, id) => find(id)],
  [
    'POST',
    /^\/v1\/checkout\/sessions\/(\w+)\/expire$/,
    (_body, id) => {
      const session = find(id);
      if (session.status !== 'open') fail('Die Zahlung ist nicht offen');
      return Object.assign(session, { status: 'expired' });
    },
  ],
  [
    'POST',
    /^\/v1\/subscriptions$/,
    (body) => {
      need(body, 'customer', 'items[0][price]', 'default_payment_method', 'off_session');
      const made = subscribe({
        price: body['items[0][price]'],
        method: find(body.default_payment_method),
        meta: metadata(body),
        coupon: body['discounts[0][coupon]'],
        trial: body.trial_period_days,
      });
      setTimeout(() => announce(made), 300);
      return made.subscription;
    },
  ],
  ['GET', /^\/v1\/subscriptions\/(\w+)$/, (_body, id) => find(id)],
  // Was die API ändert, hält sie selbst fest; ein Ereignis dazu braucht es hier nicht.
  [
    'POST',
    /^\/v1\/subscriptions\/(\w+)$/,
    (body, id) => {
      const subscription = find(id);
      const item = subscription.items.data[0];
      if (body['items[0][price]']) {
        if (body['items[0][id]'] !== item.id) fail('Die Position fehlt');
        item.price = find(body['items[0][price]']);
      }
      if (body['discounts[0][coupon]']) subscription.discount = find(body['discounts[0][coupon]']);
      if (body.trial_end) {
        subscription.status = 'trialing';
        item.current_period_end = Number(body.trial_end);
      }
      if (body.cancel_at_period_end) subscription.cancel_at_period_end = body.cancel_at_period_end === 'true';
      if (body.default_payment_method)
        subscription.default_payment_method = find(body.default_payment_method);
      return subscription;
    },
  ],
  [
    'POST',
    /^\/v1\/setup_intents$/,
    (body) => {
      need(body, 'customer', 'usage', 'allowed_payment_method_types[0]', 'metadata[user_id]');
      const setup = save('seti', {
        object: 'setup_intent',
        status: 'requires_payment_method',
        metadata: metadata(body),
        type: body['allowed_payment_method_types[0]'],
      });
      setup.client_secret = `${setup.id}_secret_test`;
      return setup;
    },
  ],
  ['GET', /^\/v1\/setup_intents\/(\w+)$/, (_body, id) => find(id)],
  ['POST', /^\/v1\/payment_methods\/(\w+)\/detach$/, (_body, id) => find(id)],
  [
    'POST',
    /^\/v1\/invoices\/create_preview$/,
    (body) => {
      const { price } = find(body.subscription).items.data[0];
      const next = find(body['subscription_details[items][0][price]']);
      return { object: 'invoice', amount_due: next.unit_amount - price.unit_amount };
    },
  ],
  [
    'GET',
    /^\/v1\/invoices$/,
    (body) => ({
      object: 'list',
      data: [...objects.values()].filter(
        (o) => o.object === 'invoice' && o.parent.subscription_details.subscription === body.subscription,
      ),
      has_more: false,
    }),
  ],
  ['GET', /^\/v1\/invoices\/(\w+)$/, (_body, id) => find(id)],
  [
    'GET',
    /^\/v1\/invoice_payments$/,
    (body) => ({
      object: 'list',
      data: [find(body.invoice).intent].filter(Boolean).map((intent) => ({
        payment: {
          type: 'payment_intent',
          payment_intent: { ...intent, latest_charge: intent.latest_charge.id },
        },
      })),
    }),
  ],
  ['GET', /^\/v1\/charges\/(\w+)$/, (_body, id) => find(id)],
  ['POST', /^\/v1\/transfers$/, (body) => (need(body, 'destination', 'source_transaction'), save('tr', {}))],
  ['POST', /^\/v2\/core\/accounts$/, () => save('acct', { object: 'v2.core.account', complete: false })],
  [
    'GET',
    /^\/v2\/core\/accounts\/(\w+)$/,
    (_body, id) => {
      const { complete, ...account } = find(id);
      const status = complete ? 'active' : 'restricted';
      return {
        ...account,
        configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { status } } } } },
        requirements: {
          entries: [
            // Bleibt auch nach der Freigabe stehen, weil Stripe es erst ab einem höheren Umsatz braucht.
            {
              awaiting_action_from: 'user',
              description: 'identity.individual.documents.primary_verification',
              minimum_deadline: { status: complete ? 'eventually_due' : 'past_due' },
            },
          ],
        },
      };
    },
  ],
  [
    'POST',
    /^\/v2\/core\/account_links$/,
    // Wer den Link öffnet, hat gleich alles angegeben und kommt zurück.
    ({ account, use_case }) => {
      find(account).complete = true;
      return { url: use_case.account_onboarding.return_url };
    },
  ],
  [
    'POST',
    /^\/v1\/identity\/verification_sessions$/,
    (body) => {
      need(body, 'type', 'return_url', 'metadata[guardian_consent_id]');
      const session = save('vs', {
        object: 'identity.verification_session',
        status: 'requires_input',
        metadata: metadata(body),
        url: body.return_url,
      });
      setTimeout(() => notify('identity.verification_session.verified', session), 300);
      return session;
    },
  ],
  [
    'POST',
    /^\/v1\/balance_settings$/,
    (body) => (need(body, 'payments[payouts][schedule][interval]'), { object: 'balance_settings' }),
  ],
  ['GET', /^\/v1\/balance$/, () => ({ object: 'balance', available: [], pending: [] })],
  ['GET', /^\/v1\/payouts$/, () => ({ object: 'list', data: [], has_more: false })],
  [
    'POST',
    /^\/test\/pay$/,
    async ({ secret, type = 'card' }) => {
      const session = find(secret.replace('_secret_test', ''));
      if (session.status !== 'open') fail('Die Zahlung ist nicht offen');
      if (!Object.values(session.body).includes(type)) fail(`${type} ist hier nicht erlaubt`);
      const { body } = session;
      Object.assign(session, { status: 'complete', payment_status: 'paid' });
      if (body.mode === 'payment') {
        const amount = Number(body['line_items[0][price_data][unit_amount]']);
        session.payment_intent = pay(amount, body['line_items[0][price_data][currency]'], type);
        await notify('checkout.session.completed', { id: session.id });
        return {};
      }
      const card = { brand: 'visa', last4: '4242', exp_month: 4, exp_year: 2030, wallet: null };
      const made = subscribe({
        price: body['line_items[0][price]'],
        method: save('pm', { object: 'payment_method', type, ...(type === 'card' && { card }) }),
        meta: metadata(body, 'subscription_data[metadata]'),
        coupon: body['discounts[0][coupon]'],
        trial: body['subscription_data[trial_period_days]'],
      });
      session.subscription = made.subscription.id;
      await announce(made);
      await notify('checkout.session.completed', { id: session.id });
      return {};
    },
  ],
  [
    'POST',
    /^\/test\/setup$/,
    async ({ secret }) => {
      const setup = find(secret.replace('_secret_test', ''));
      const card = { brand: 'mastercard', last4: '4444', exp_month: 7, exp_year: 2031, wallet: null };
      setup.payment_method = save('pm', {
        object: 'payment_method',
        type: setup.type,
        ...(setup.type === 'card' && { card }),
      });
      setup.status = 'succeeded';
      await notify('setup_intent.succeeded', { id: setup.id });
      return {};
    },
  ],
  // Der Worker schickt Erstattungen jede Minute weg, also auch mitten in einem Test. Sie bleiben hier unterwegs.
  [
    'POST',
    /^\/v1\/refunds$/,
    (body) => {
      need(body, 'charge', 'amount', 'metadata[refund_id]');
      const { charge, amount } = body;
      return save('re', {
        object: 'refund',
        charge,
        amount: Number(amount),
        status: 'pending',
        metadata: metadata(body),
      });
    },
  ],
  ['GET', /^\/health$/, () => ({})],
];

createServer(async (request, response) => {
  let text = '';
  for await (const chunk of request) text += chunk;
  const url = new URL(request.url, 'http://stripe');
  const answer = (status, body) =>
    response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  const json = request.headers['content-type']?.includes('json');
  const body = json ? JSON.parse(text || '{}') : Object.fromEntries(new URLSearchParams(text || url.search));
  for (const [method, path, handle] of routes) {
    const match = request.method === method && path.exec(url.pathname);
    if (!match) continue;
    try {
      checkExpand(body);
      return answer(200, await handle(body, match[1]));
    } catch (error) {
      if (!(error instanceof Refused)) console.error(error);
      return answer(400, { error: { type: 'invalid_request_error', message: error.message } });
    }
  }
  console.error(`Nicht nachgebildet: ${request.method} ${url.pathname}`);
  answer(404, { error: { type: 'invalid_request_error', message: 'Nicht nachgebildet' } });
}).listen(Number(PORT));
