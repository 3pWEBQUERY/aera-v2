import { defineConfig } from 'vitest/config';

/** Wie weit die Tests die Zahlungs- und Zugriffslogik abdecken. Verlangt sind 90 % (PRD, Abschnitt 12). */
export default defineConfig({
  test: {
    projects: ['apps/api', 'apps/worker', 'apps/cron', 'packages/core', 'packages/db', 'apps/web'],
    maxWorkers: 3,
    coverage: {
      provider: 'v8',
      reporter: ['text'],
      reportOnFailure: true,
      include: [
        'apps/api/src/lib/{access,checkout,library}.ts',
        'apps/api/src/routes/{checkout,payment-methods,payments,stripe-webhook,subscriptions}.ts',
        'apps/worker/src/{payment-notifications,settlement,stripe-event}.ts',
        'packages/core/src/{fees,money,vat}.ts',
        'packages/db/src/{deletion,dunning,inbox,license-keys,memberships,purchases,referrals,refunds,statements}.ts',
      ],
      thresholds: { lines: 90, functions: 90, statements: 90 },
    },
  },
});
