import { MESSAGE_MAX } from './inbox';

/** Willkommensablauf (B-8). */
export const WELCOME_MAX = 5;
export const WELCOME_TEXT_MAX = MESSAGE_MAX;
/** Höchstens so lange nach dem Beitritt. */
export const WELCOME_DELAY_MAX_HOURS = 60 * 24;

/** Platzhalter für den Namen der Person, in jeder automatischen Nachricht. */
export const NAME_PLACEHOLDER = '{name}';
/** Ohne Namen fällt der Platzhalter samt dem Abstand davor weg: «Hallo {name}!» wird zu «Hallo!». */
export const fillName = (text: string, name: string | null) =>
  name ? text.replaceAll(NAME_PLACEHOLDER, () => name) : text.replaceAll(/[ \t]*\{name\}/g, '').trim();

/** Eigene Automationen (ST-8): so viele je Creator und so viele Schritte je Automation. */
export const AUTOMATIONS_MAX = 20;
export const AUTOMATION_STEPS_MAX = 5;
export const AUTOMATION_NAME_MAX = 80;
export const AUTOMATION_DELAY_MAX_HOURS = 60 * 24;
/** So lange gilt ein geschenkter Zugang höchstens, wenn er befristet ist. */
export const AUTOMATION_ACCESS_MAX_DAYS = 366;

export const TRIGGERS = [
  'member_started',
  'member_canceling',
  'member_ended',
  'followed',
  'purchased',
  'tipped',
] as const;
export type Trigger = (typeof TRIGGERS)[number];
/** Anlässe rund um eine Mitgliedschaft; nur sie lassen sich auf Stufen begrenzen. */
export const forTiers = (trigger: Trigger) => trigger.startsWith('member_');
