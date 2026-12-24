import { z } from 'zod';

/** Wunsch-Anfragen (D-6): Grenzen und Formular, gemeinsam für API, Worker und Web. */

export const REQUEST_KINDS = ['video', 'feedback', 'greeting', 'other'] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];

/** So lange hat der Creator Zeit, sich zu entscheiden, höchstens aber die Lieferfrist. */
export const REQUEST_DECISION_DAYS = 7;
/** So viele Stunden vor Ablauf einer Frist bekommt der Creator eine Erinnerung. */
export const REMIND_HOURS = 24;
export const REQUEST_TYPES_MAX = 20;
export const FIELDS_MAX = 8;
export const ANSWER_MAX = 1000;

export const requestField = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]{1,36}$/),
  label: z.string().trim().min(1).max(120),
  type: z.enum(['short', 'long', 'link']),
  required: z.boolean(),
});
export type RequestField = z.infer<typeof requestField>;

export const requestAnswer = z.object({
  label: z.string(),
  type: requestField.shape.type,
  value: z.string(),
});
export type RequestAnswer = z.infer<typeof requestAnswer>;

/** Adresse aus einer Antwort. Ohne «https://» ergänzt, alles ausser Webseiten ergibt null. */
export function answerLink(value: string): string | null {
  const text = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  if (!URL.canParse(text)) return null;
  const { protocol, hostname, href } = new URL(text);
  return ['http:', 'https:'].includes(protocol) && hostname.includes('.') ? href : null;
}
