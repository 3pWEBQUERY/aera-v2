import type { App } from '../plugins/validation';

export async function healthRoutes(app: App) {
  app.get('/health', async () => {
    await Promise.all([app.ctx.db.$queryRaw`select 1`, app.ctx.redis.ping()]);
    return { status: 'ok' };
  });
}
