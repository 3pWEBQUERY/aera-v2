// Run from apps/macos with ../../node_modules/.bin/tsx Scripts/StudioSchema.mts.
// Capture only route declarations. No HTTP server, handler or database is used.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire(new URL('../../api/package.json', import.meta.url));
const { z } = require('zod');
const modules = `
  creator ecosystem episodes guardian community link-pages link-bookings link-requests domains translations posts collections pricing-templates
  promo-codes tiers guest-posts bundles courses passes shop products retention automations requests
  calls group-sessions broadcasts alerts stream discord integrations imports referrals fan-referrals
  splits recommendations avatar-packs highlights wishlist goals campaigns links team comments analytics
  members payments payouts statements forums forum-wiki exports inbox growth studio admin admin-creators
  admin-payments admin-platform admin-scans admin-server admin-users support media
`
  .trim()
  .split(/\s+/);
const result = {};
const app = { ctx: { env: { WEB_ORIGIN: 'https://ovateo.com' } } };
for (const verb of ['get', 'post', 'put', 'patch', 'delete']) {
  app[verb] = (path, options) => {
    if (typeof path !== 'string') return;
    const schema = options?.schema?.body;
    const fields = schema
      ? z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any', target: 'draft-7' })
      : null;
    result[verb + ' ' + path] = { team: options?.config?.team, fields };
  };
}
for (const name of modules) {
  const module = await import('../../api/src/routes/' + name + '.ts');
  for (const [key, register] of Object.entries(module)) {
    if (typeof register === 'function' && /Routes$/.test(key)) await register(app);
  }
}

// Page content is validated per section by the API, after parsing the envelope.
const { sectionContent } = await import('../../../packages/core/src/page.ts');
const { linkBlockContent } = await import('../../../packages/core/src/link-page.ts');
for (const [path, sections] of Object.entries({ home: sectionContent, links: linkBlockContent })) {
  const page = structuredClone(result['patch /pages/:kind']);
  const props = page.fields.properties;
  if (path === 'home') delete props.settings;
  props.sections.items = {
    oneOf: Object.entries(sections).map(([kind, body]) => ({
      type: 'object',
      required: ['kind', 'is_visible', 'content'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        kind: { type: 'string', const: kind },
        is_visible: { type: 'boolean' },
        content: z.toJSONSchema(body, { io: 'input', unrepresentable: 'any', target: 'draft-7' }),
      },
    })),
  };
  result['patch /pages/' + path] = page;
}
delete result['patch /pages/:kind'];
// Each editorial command has its own native workflow and permission.
const { command } = await import('../../api/src/lib/fm/studio.ts');
for (const variant of command.options) {
  const fields = z.toJSONSchema(variant, { io: 'input', unrepresentable: 'any', target: 'draft-7' });
  const op = fields.properties.op.const;
  if (op === 'import' || op === 'review') continue;
  const role = ['book', 'edit'].includes(op)
    ? ['editorial']
    : ['moderate', 'allocate'].includes(op)
      ? ['moderation']
      : op === 'rule'
        ? ['finance']
        : undefined;
  result['post /fm/studio/' + op] = { fields, team: role };
}
const list = (a) => a.flatMap((x) => x.enum ?? ('const' in x ? [x.const] : []));
function field(source, key, path) {
  if (Array.isArray(source.type)) {
    const type = source.type.find((t) => t !== 'null');
    return { ...field({ ...source, type }, key, path), nullable: true };
  }
  const alternatives = source.anyOf ?? source.oneOf ?? [];
  const choices = alternatives.filter((x) => x.type !== 'null');
  const nullable = alternatives.length !== choices.length;
  const extras = { nullable: nullable || undefined, initial: source.default };
  if (choices.length === 1) return { ...field(choices[0], key, path), ...extras };
  if (choices.length && choices.every((x) => x.properties)) {
    const discriminator = ['kind', 'model', 'type', 'trigger', 'event'].find((k) =>
      choices.every((x) => list([x.properties[k] ?? {}]).length),
    );
    if (discriminator)
      return {
        type: 'variant',
        discriminator,
        choices: choices.flatMap((x) =>
          list([x.properties[discriminator]]).map((kind) => {
            const { [discriminator]: _, ...properties } = x.properties;
            return { kind, ...field({ ...x, properties }, key, path) };
          }),
        ),
        ...extras,
      };
  }
  const schema = choices.find((x) => x.type === 'integer') ?? choices[0] ?? source;
  let values = choices.length && choices.every((x) => list([x]).length) ? list(choices) : schema.enum;
  if (key === 'minutes' && path.includes('booking-types')) values = [15, 30, 45, 60, 90, 120];
  if (key === 'minutes' && path.includes('group-sessions')) values = [30, 45, 60, 90, 120, 180];
  if (key === 'cancel_hours') values = [2, 12, 24, 48, 72, 168];
  if (path.endsWith('/booking-settings'))
    values =
      { gap_minutes: [0, 15, 30, 60], notice_hours: [1, 4, 24, 48, 168], ahead_days: [7, 14, 30, 60, 90] }[
        key
      ] ?? values;
  const { type, format, minimum, minLength, maxLength, minItems, maxItems } = schema;
  let { maximum } = schema;
  if (key === 'percent' && path.includes('promo-codes')) maximum = 100;
  const children =
    schema.properties &&
    Object.entries(schema.properties).map(([name, item]) => ({
      key: name,
      required: schema.required?.includes(name) || undefined,
      ...field(item, name, path),
    }));
  return {
    type: type ?? 'string',
    format,
    values,
    minimum,
    maximum,
    minLength,
    maxLength,
    minItems,
    maxItems,
    fixed: values ? undefined : schema.const,
    children,
    item: schema.items && field(schema.items, key, path),
    ...extras,
  };
}
// The app uses a fixed menu of operations. Only input metadata is bundled.
const catalog = {};
for (const [operation, { fields, team }] of Object.entries(result)) {
  const [method, path] = operation.split(' ');
  if (
    method === 'get' ||
    /^\/(internal|link-blocks|guardian-payouts|visits|waitlist|stream-moderation|me)\//.test(path)
  )
    continue;
  const name = operation.replace(/:\w+/g, ':id');
  catalog[name] = {
    team:
      path === '/comments/:commentId' || path.includes('/moderation/')
        ? ['moderation']
        : team === 'any'
          ? ['any']
          : team,
    body: fields ? field(fields, '', operation) : undefined,
  };
}
writeFileSync('Config/StudioForms.json', JSON.stringify(catalog, null, 2) + '\n');
