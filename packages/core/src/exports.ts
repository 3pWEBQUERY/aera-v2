/** Exporte eines Creators (ST-5, ST-6). Den eigenen Datenexport eines Kontos (F-7) gibt es getrennt davon. */
export const CREATOR_EXPORTS = ['creator_full', 'members', 'content', 'revenue', 'accounting'] as const;
export type CreatorExport = (typeof CREATOR_EXPORTS)[number];
export const isCreatorExport = (kind: string): kind is CreatorExport =>
  (CREATOR_EXPORTS as readonly string[]).includes(kind);
/** Diese Exporte lassen sich auf einen Zeitraum begrenzen. */
export const PERIOD_EXPORTS: readonly CreatorExport[] = ['revenue', 'accounting'];
/** So lange liegt ein fertiger Export bereit. */
export const EXPORT_DAYS = 7;
