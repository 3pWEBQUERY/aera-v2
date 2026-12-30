import { createHash } from 'node:crypto';
import type { AstraStep } from '@aera/core/assistant';
import { PAGE_LOCALES, type PageLocale } from '@aera/core/translation';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { prepareWebsite, websiteContext, websiteInstructions } from './astra-website';
import { Problem } from './problem';

type Verb = 'POST' | 'PATCH' | 'PUT';
type Operation = { method: Verb; path: string; title: string };
type Resource = { label: string; href: string; read: string; operations: Record<string, Operation> };
const edit = (path: string, method: Verb = 'PATCH', title = 'Ändern'): Operation => ({ path, method, title });
const setting = (label: string, href: string, path: string, method: Verb = 'PATCH'): Resource => ({
  label,
  href: '/studio/' + href,
  read: path,
  operations: { edit: edit(path, method) },
});
const list = (label: string, href: string, path: string, id: string, method: Verb = 'PATCH'): Resource => ({
  ...setting(label, href, path),
  operations: { create: edit(path, 'POST', 'Erstellen'), edit: edit(path + '/:' + id, method) },
});

// Ausschliesslich diese Studio-Aktionen sind erreichbar. Kein vom Modell gelieferter URL,
// keine Kontoeinstellungen, Zahlungsabwicklung, Rechtevergabe oder privaten Nachrichten.
const resources: Record<string, Resource> = {
  website: {
    label: 'Website, Social-Profil, Vorlagen, Design und Seiten',
    href: '/studio/website',
    read: '/creators/me/website',
    operations: {
      save: edit('/creators/me/website', 'PATCH', 'Entwurf speichern'),
      publish: edit('/creators/me/website/publish', 'POST', 'Website veröffentlichen'),
    },
  },
  profile: setting('Creator-Profil und Einstellungen', 'einstellungen', '/creators/me'),
  theme: setting('Farben, Logo, Schriften und Social Links', 'design', '/creators/me/theme'),
  features: {
    ...setting('Funktionen ein- oder ausschalten', 'erweiterungen', '/creators/me/features'),
    operations: { edit: edit('/creators/me/features/:feature') },
  },
  home: setting('Startseite und Suchmaschinen', 'suche', '/pages/home'),
  links: setting('Link-Seite und Link-Blöcke', 'links', '/pages/links'),
  languages: setting('Übersetzung', 'sprachen', '/creators/me/translation', 'PUT'),
  posts: {
    ...list('Beiträge', 'beitraege', '/posts', 'postId'),
    operations: {
      create: edit('/posts', 'POST', 'Entwurf erstellen'),
      edit: edit('/posts/:postId'),
      publish: edit('/posts/:postId/publish', 'POST', 'Beitrag veröffentlichen oder planen'),
      pin: edit('/posts/:postId/pin', 'PUT', 'Anheften'),
      archive: edit('/posts/:postId/archive', 'POST', 'Archivieren'),
      unschedule: edit('/posts/:postId/unschedule', 'POST', 'Planung aufheben'),
    },
  },
  collections: list('Sammlungen und Reihen', 'sammlungen', '/collections', 'collectionId', 'PUT'),
  tiers: list('Mitgliedschaften und Stufen', 'angebote', '/tiers', 'tierId'),
  products: list('Produkte und Angebote', 'angebote', '/products', 'productId'),
  bundles: list('Pakete', 'angebote', '/bundles', 'bundleId'),
  pricing: list('Preisvorlagen', 'angebote', '/pricing-templates', 'templateId', 'PUT'),
  coupons: list('Rabattcodes', 'rabatte', '/promo-codes', 'promoCodeId'),
  goals: list('Finanzierungsziele', 'ziel', '/funding-goals', 'goalId'),
  forums: list('Foren und Community', 'forum', '/forums', 'forumId'),
  courses: list('Kurse', 'kurse', '/courses', 'courseId'),
  calls: list('Termintypen', 'calls', '/booking-types', 'bookingTypeId', 'PUT'),
  sessions: {
    ...list('Gruppentermine', 'calls', '/group-sessions', 'sessionId', 'PUT'),
    read: '/group-sessions?as=creator',
  },
  requests: list('Anfrageangebote', 'anfragen/angebote', '/request-types', 'requestTypeId', 'PUT'),
  campaigns: list('Aktionsseiten', 'aktionsseiten', '/campaigns', 'campaignId'),
  automations: list('Automationen', 'automationen', '/automations', 'automationId', 'PUT'),
  alerts: list('Stream-Alerts', 'stream-alerts', '/alert-widgets', 'widgetId', 'PUT'),
  overlays: list('Stream-Overlays', 'stream-shop', '/overlay-widgets', 'overlayId', 'PUT'),
  avatars: list('Avatarpakete', 'avatare', '/creators/me/avatar-packs', 'avatarPackId', 'PUT'),
  wishlist: {
    ...setting('Wunschliste', 'wunschliste', '/wishlist'),
    operations: {
      edit: edit('/wishlist/settings', 'PUT'),
      create: edit('/wishlist/items', 'POST', 'Wunsch hinzufügen'),
      organize: edit('/wishlist/organize', 'POST', 'Sortieren'),
    },
  },
  hours: setting('Verfügbarkeit, Buchungszeiten und Abwesenheiten', 'calls', '/booking-settings', 'PUT'),
  loyalty: list('Treue-Belohnungen', 'bindung', '/retention/loyalty', 'loyaltyRuleId', 'PUT'),
  welcome: setting('Willkommensnachrichten für neue Mitglieder', 'bindung', '/retention/welcome', 'PUT'),
  winback: setting('Rückgewinnungsangebote', 'bindung', '/retention/win-back', 'PUT'),
  annual: setting('Jahresangebot', 'bindung', '/retention/offers', 'PUT'),
  linkPages: list('Zusätzliche Link-Seiten', 'links', '/link-pages', 'slug'),
  visibility: {
    label: 'Creator-Seite online oder offline stellen',
    href: '/seite',
    read: '/creators/me/publish-state',
    operations: {
      publish: edit('/creators/me/publish', 'POST', 'Gesamte Seite veröffentlichen'),
      unpublish: edit('/creators/me/unpublish', 'POST', 'Gesamte Seite offline nehmen'),
    },
  },
  shop: setting('Shop und Versand', 'versand', '/shop/settings', 'PUT'),
};
export const areas = Object.entries(resources)
  .map(([key, value]) => key + ' = ' + value.label)
  .join('\n');

export const operationInput = z.strictObject({
  area: z.string(),
  op: z.string(),
  target: z.string(),
  args: z.string().max(32000),
});
type Input = z.infer<typeof operationInput>;
export type Job = { input: Input; fingerprint: string };
type Data = Record<string, unknown>;
type Workspace = Awaited<ReturnType<typeof inspectArea>>;
function definition(area: string) {
  if (!Object.hasOwn(resources, area)) throw new Error('Dieser Bereich steht nicht zur Verfügung.');
  return resources[area]!;
}
const schemaKey = (method: string, path: string) =>
  method + ' /v1' + path.replace(/^\/pages\/(home|links)$/, '/pages/:kind');
// Die Eingabeformate stammen direkt aus den registrierten Studio-Routen.
export function collectSchemas(app: FastifyInstance) {
  const schemas = new Map<string, z.ZodType | null>();
  const allowed = new Set(
    Object.values(resources).flatMap((r) =>
      Object.values(r.operations).map((op) => schemaKey(op.method, op.path)),
    ),
  );
  app.addHook('onRoute', (route) => {
    const key = route.method + ' ' + route.url;
    if (!allowed.has(key) || !route.config?.access || route.config.role) return;
    const schema = route.schema?.body;
    if (schema === undefined || schema instanceof z.ZodType) schemas.set(key, schema ?? null);
  });
  return schemas;
}
export type Schemas = ReturnType<typeof collectSchemas>;
export function studioClient(app: FastifyInstance, req: FastifyRequest, creator: string) {
  return async (path: string, method: Verb | 'GET' = 'GET', body?: object): Promise<Data> => {
    const result = await app.inject({
      method,
      url: '/v1' + path,
      remoteAddress: req.ip,
      headers: {
        cookie: req.headers.cookie ?? '',
        'x-workspace': creator,
        'x-csrf-token': String(req.headers['x-csrf-token'] ?? ''),
        origin: app.ctx.env.WEB_ORIGIN,
      },
      ...(body ? { payload: body } : {}),
    });
    if (result.statusCode < 200 || result.statusCode >= 300) {
      let reason = 'Diese Änderung konnte nicht übernommen werden.';
      try {
        const { code, title } = result.json();
        if (code === 'mfa_required') reason = 'Bitte bestätige zuerst den zweiten Faktor.';
        else if (result.statusCode === 409)
          reason = 'Der Stand hat sich geändert. Bitte erstelle einen neuen Vorschlag.';
        else if (result.statusCode < 500 && typeof title === 'string') reason = title.slice(0, 220);
      } catch {
        /* Keine fremden Fehlertexte weiterreichen. */
      }
      throw new Problem(409, 'astra_action_failed', reason);
    }
    return result.body ? result.json() : {};
  };
}
type Client = ReturnType<typeof studioClient>;
const clean = (field: string, v: unknown): unknown => {
  if (
    /^origin$|^contributions$|^proposals$|^sold$|^calendar$|token|password|secret|email_address|phone_number|address|recipient|customer|^user|^owner|^members$|^buyer|^shipping|^account|^license|^payment|^bank|^orders$|^feed_url|^moderator|^overlay_url|^widget_url|^preview_url|^private/i.test(
      field,
    )
  )
    return undefined;
  if (typeof v === 'string' && v.includes('?') && /^https?:/.test(v)) return undefined;
  return v;
};
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const identity = (row: Data) => String(row.id ?? row.key ?? row.slug ?? '');
export async function inspectArea(client: Client, area: string, schemas: Schemas, locale?: PageLocale) {
  const resource = definition(area);
  const data = await client(
    area === 'languages' && locale ? resource.read + '?locale=' + locale : resource.read,
  );
  if (area === 'forums') {
    const chats = await client('/forums?kind=chat');
    if (Array.isArray(data.items) && Array.isArray(chats.items)) data.items.push(...chats.items);
  }
  if (area === 'website') {
    data.creator = await client('/creators/me');
    if (!data.draft && !data.live)
      [data.theme, data.page] = await Promise.all([client('/creators/me/theme'), client('/pages/home')]);
    return {
      area,
      resource,
      data,
      rows: [] as Data[],
      context: websiteInstructions + '\n' + websiteContext(data),
      fingerprint: hash(JSON.stringify([data.revision, data.basis, data.targets, data.images])),
    };
  }
  const rows: Data[] = Array.isArray(data)
    ? data
    : Array.isArray(data.items)
      ? data.items
      : area === 'loyalty' && Array.isArray(data.rules)
        ? data.rules
        : [];
  // Nur bearbeitbare Felder in den Kontext. Keine Adressen, Zugangsdaten oder Beiträge von Fans.
  const fields = [
    'id',
    'key',
    'name',
    'title',
    'label',
    'enabled',
    'available',
    'status',
    'slug',
    'updated_at',
    'description',
    'code',
    'currency',
    'amount_minor',
    'published',
    'prices',
    'benefits',
    'start',
    'starts_at',
    'ends_at',
    'duration_minutes',
    'active',
    'kind',
    'type',
    'trigger',
    'tier_ids',
    'item_ids',
    'once',
    'steps',
    'pinned',
    'published_at',
    'publish_at',
    'comments_enabled',
    'tags',
    'collection_ids',
    'post_ids',
    'access',
    'excerpt',
    'birthday',
    'archived',
    'target_minor',
    'collective',
  ];
  const collection = Array.isArray(data) || Array.isArray(data.items);
  const items = rows.map((row) =>
    Object.fromEntries(fields.filter((k) => Object.hasOwn(row, k)).map((k) => [k, row[k]])),
  );
  const compact =
    area === 'wishlist'
      ? {
          enabled: data.enabled,
          stream: data.stream,
          thanks: data.thanks,
          suggestions: data.suggestions,
          items,
        }
      : area === 'shop'
        ? data.config
        : collection
          ? items
          : data;
  const snapshot = JSON.stringify(compact, clean);
  const formats = Object.entries(resource.operations).map(([op, operation]) => {
    const schema = schemas.get(schemaKey(operation.method, operation.path));
    if (schema === undefined) return '';
    if (area === 'shop')
      return 'edit target="" args={returns?:string, member_free?:boolean, pickup_info?:string}. Lieferadresse und Tarife bleiben erhalten.';
    const json = schema ? z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any', reused: 'ref' }) : {};
    return (
      op +
      ' ' +
      operation.title +
      ' ' +
      (operation.path.includes(':') ? 'target=id/key' : 'target=""') +
      ' args=' +
      JSON.stringify(json).slice(0, 16000)
    );
  });
  return {
    area,
    resource,
    data,
    rows,
    context: area + ' aktueller Stand ' + snapshot.slice(0, 12000) + '\n' + formats.join('\n'),
    fingerprint: hash(area === 'shop' ? JSON.stringify(data.config) : snapshot),
  };
}

const fieldNames: Record<string, string> = {
  bio: 'Über mich',
  title: 'Titel',
  name: 'Name',
  accent_color: 'Akzentfarbe',
  background_color: 'Hintergrund',
  text_color: 'Textfarbe',
  font: 'Schrift',
  enabled: 'Aktiv',
  description: 'Beschreibung',
  type: 'Typ',
  blocks: 'Inhalt',
  seo_title: 'Seitentitel',
  seo_description: 'Suchbeschreibung',
  access: 'Zugriff',
  publish_at: 'Zeitpunkt',
  amount_minor: 'Preis in kleinster Währungseinheit',
};
function preview(args: Data) {
  return Object.entries(args)
    .map(([key, val]) => {
      const text =
        val === null
          ? 'entfernen'
          : val === true
            ? 'Ja'
            : val === false
              ? 'Nein'
              : typeof val === 'object'
                ? JSON.stringify(val, null, 2)
                : String(val);
      return (fieldNames[key] ?? key.replaceAll('_', ' ')) + ' · ' + text;
    })
    .join('\n');
}
// PUT ersetzt alle Texte einer Sprache. Vorschau und Freigabe müssen denselben Sprachstand prüfen.
export async function targetArea(client: Client, work: Workspace, input: Input, schemas: Schemas) {
  if (input.area !== 'languages') return work;
  const { locale } = z.object({ locale: z.enum(PAGE_LOCALES).optional() }).parse(JSON.parse(input.args));
  if (locale === work.data.page_locale) throw new Error('Wähle eine andere Sprache als das Original.');
  return locale && locale !== work.data.locale ? inspectArea(client, input.area, schemas, locale) : work;
}

export function prepareJob(input: Input, work: Workspace, schemas: Schemas) {
  const { resource, area, data, rows } = work;
  if (area !== input.area) throw new Error('Falscher Bereich.');
  const parsed = z.record(z.string(), z.unknown()).parse(JSON.parse(input.args));
  let args: Data = parsed;
  let op = input.op;
  let detail = preview(args);
  if (area === 'shop') {
    if (
      !Object.keys(parsed).length ||
      !Object.keys(parsed).every((k) => ['returns', 'member_free', 'pickup_info'].includes(k))
    )
      throw new Error('Nur Rückgabetext, Mitgliederversand oder Abholhinweise bearbeiten.');
    args = { ...(data.config as Data), ...parsed };
  }
  if (area === 'wishlist' && op === 'edit')
    args = {
      enabled: data.enabled,
      suggestions: data.suggestions,
      stream: data.stream,
      thanks: data.thanks,
      birthday: data.birthday,
      ...parsed,
    };
  if (area === 'home' || area === 'links') args = { ...parsed, updated_at: data.updated_at };
  if (area === 'languages' && Array.isArray(parsed.texts)) {
    if (!Array.isArray(data.texts) || (parsed.locale && parsed.locale !== data.locale))
      throw new Error('Übersetzung fehlt.');
    const known = new Set(data.texts.map((t) => t.source));
    const changed = new Set(parsed.texts.map((t) => t.source));
    if (changed.size !== parsed.texts.length || [...changed].some((source) => !known.has(source)))
      throw new Error('Nur vorhandene Originaltexte je einmal übersetzen.');
    const retained = data.texts
      .filter((t) => t.text && !changed.has(t.source))
      .map(({ source, text }) => ({ source, text }));
    args = { ...parsed, locale: data.locale, texts: [...retained, ...parsed.texts] };
    detail = preview({ ...parsed, locale: data.locale });
  }
  if (area === 'website') {
    if (!['save', 'publish'].includes(op) || ('publish' in parsed && parsed.publish !== (op === 'publish')))
      throw new Error('Bitte Entwurf und Veröffentlichung unterscheiden.');
    const proposal = prepareWebsite(data, { ...parsed, publish: op === 'publish' });
    args = proposal.body as Data;
    op = proposal.publish ? 'publish' : 'save';
    detail =
      proposal.summary +
      '\n' +
      (Array.isArray(parsed.edits)
        ? parsed.edits
            .map((item) => {
              const value = item.value;
              const label = (
                { set: 'Setzen', insert: 'Einfügen', remove: 'Entfernen', move: 'Verschieben' } as Record<
                  string,
                  string
                >
              )[item.op];
              return [
                label,
                item.path,
                value !== undefined
                  ? typeof value === 'object'
                    ? JSON.stringify(value, null, 2)
                    : String(value)
                  : '',
                item.index !== undefined ? 'Position ' + (item.index + 1) : '',
              ]
                .filter(Boolean)
                .join(' · ');
            })
            .join('\n')
        : '');
  }
  if (!Object.hasOwn(resource.operations, op)) throw new Error('Unbekannte Aktion.');
  const action = resource.operations[op]!;
  const schema = schemas.get(schemaKey(action.method, action.path));
  if (schema === undefined) throw new Error('Diese Studio-Funktion ist nicht verfügbar.');
  const target = action.path.includes(':') ? rows.find((r) => identity(r) === input.target) : null;
  if (action.path.includes(':') && (!target || !/^[a-zA-Z0-9_-]{1,70}$/.test(input.target)))
    throw new Error('Bitte wähle eine vorhandene Kennung.');
  if (!action.path.includes(':') && input.target) throw new Error('Hier darf kein Ziel angegeben sein.');
  if (!schema && Object.keys(args).length) throw new Error('Keine weiteren Angaben möglich.');
  if (schema) {
    const valid = schema.safeParse(args);
    if (!valid.success)
      throw new Error(
        'Ungültige Felder ' +
          valid.error.issues
            .slice(0, 5)
            .map((e) => e.path.join('.') + ' ' + e.message)
            .join(', '),
      );
  }
  if (op === 'edit' && !Object.keys(parsed).length) throw new Error('Es fehlt eine konkrete Änderung.');
  const label = target
    ? String(target.title ?? target.name ?? target.key ?? target.code ?? input.target)
    : '';
  const step: AstraStep = {
    title: [resource.label, action.title, label].filter(Boolean).join(' · '),
    detail,
    href: resource.href,
  };
  const job: Job = { input, fingerprint: work.fingerprint };
  const path = action.path.replace(/:[a-zA-Z]+/, input.target);
  return { step, job, run: (client: Client) => client(path, action.method, schema ? args : undefined) };
}

export async function checkJobs(client: Client, jobs: Job[], schemas: Schemas) {
  const contexts = new Map<string, Workspace>();
  const tasks = [];
  for (const job of jobs) {
    const { area } = job.input;
    const current = contexts.get(area) ?? (await inspectArea(client, area, schemas));
    contexts.set(area, current);
    const work = await targetArea(client, current, job.input, schemas);
    if (work.fingerprint !== job.fingerprint)
      throw new Problem(409, 'astra_stale', 'Dieser Stand hat sich geändert. Bitte frage erneut.');
    tasks.push(prepareJob(job.input, work, schemas));
  }
  return tasks;
}
