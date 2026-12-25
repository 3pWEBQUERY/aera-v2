import { invalidField } from '../lib/problem';
import { otherLocale, PAGE_LOCALES, TRANSLATION_MAX } from '@aera/core/translation';
import { z } from 'zod';
import { editing } from '../lib/creators';
import { pageTexts, translationView } from '../lib/translation';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

/** Übersetzungen der Creator-Seite (S-8). */
export async function translationRoutes(app: App) {
  const { db } = app.ctx;

  app.get(
    '/creators/me/translation',
    {
      config: { access: 'user' },
      schema: { querystring: z.object({ locale: z.enum(PAGE_LOCALES).optional() }) },
    },
    async (request) => {
      const creator = await db.creators.findUniqueOrThrow({
        where: { id: requireCreator(request).creatorId },
      });
      return translationView(db, creator, request.query.locale);
    },
  );

  app.put(
    '/creators/me/translation',
    {
      config: { access: 'user' },
      schema: {
        body: z.strictObject({
          locale: z.enum(PAGE_LOCALES).optional(),
          is_published: z.boolean(),
          texts: z
            .array(z.strictObject({ source: z.string(), text: z.string().trim().max(TRANSLATION_MAX) }))
            .max(3000),
        }),
      },
    },
    (request) =>
      editing(request, async (tx, creator) => {
        const { is_published, texts, locale = otherLocale(creator.locale) } = request.body;
        if (locale === creator.locale)
          throw invalidField('locale', 'invalid', 'Wähle eine andere Sprache als das Original');
        // Was nicht mehr auf der Seite steht, fällt weg. So wächst die Zeile nicht mit jeder Änderung.
        const known = new Set((await pageTexts(tx, creator)).map(({ source }) => source));
        const data = {
          is_published,
          texts: Object.fromEntries(
            texts.flatMap(({ source, text }) => (text && known.has(source) ? [[source, text]] : [])),
          ),
        };
        const key = { creator_id: creator.id, locale };
        await tx.page_translations.upsert({
          where: { creator_id_locale: key },
          create: { ...key, ...data },
          update: data,
        });
        return translationView(tx, creator, locale);
      }),
  );
}
