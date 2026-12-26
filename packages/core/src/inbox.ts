/** Regeln des Postfachs, die API und Web gemeinsam nutzen (D-1, D-4). */

export const MESSAGE_MAX = 2000;
/** Anhänge je Nachricht (D-3). */
export const ATTACHMENTS_MAX = 10;
/** Obergrenze für Dateien von Fans. Creator dürfen so viel wie in Beiträgen. */
export const FAN_FILE_MAX_BYTES = 50 * 1024 * 1024;
/** So lang darf ein Video von einem Fan sein. Alle Videos teilen sich die Umwandlung auf dem eigenen Server. */
export const FAN_VIDEO_MAX_MS = 3 * 60_000;
/** Reaktionen auf eine Nachricht, je Person höchstens eine. */
export const MESSAGE_REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🔥', '👏'] as const;
export const MESSAGE_TEMPLATES_MAX = 50;
export const MESSAGE_TEMPLATE_TITLE_MAX = 60;
/** Rundnachrichten in 24 Stunden je Creator (D-5). */
export const BROADCASTS_PER_DAY = 5;

export const WHO_CAN_WRITE = ['everyone', 'followers', 'members', 'paid_only', 'nobody'] as const;
export type WhoCanWrite = (typeof WHO_CAN_WRITE)[number];

export const INBOX_FILTERS = ['all', 'unread', 'unanswered', 'paid', 'due_soon'] as const;
export type InboxFilter = (typeof INBOX_FILTERS)[number];

/** Ab so vielen Stunden vor Ablauf der Antwortfrist zählt eine bezahlte Nachricht als dringend. */
export const DUE_SOON_HOURS = 48;

export const GROUP_SIZE = 100;
export const GROUP_NAME_MAX = 80;
export const GROUP_DESCRIPTION_MAX = 400;
export const GROUP_ICONS = ['💬', '🎧', '🎮', '🎨', '📷', '🎵', '🌿', '⚽', '❤️', '⭐', '🚀', '📚'] as const;
