/** Meldungen über WebSocket. Sie sagen nur, was sich geändert hat; den Inhalt lädt der Browser über die API. */
/** `seen`: Jemand hat das Gespräch gelesen. */
export type RealtimeEvent = { type: 'message' | 'seen'; conversation_id: string };

/** Kanal in Redis für alles, was ein Konto betrifft. */
export const userChannel = (userId: string) => `realtime:user:${userId}`;

interface Publisher {
  publish(channel: string, message: string): Promise<unknown>;
}

/**
 * Meldet eine Änderung an alle offenen Fenster dieser Konten, über alle Prozesse der API hinweg. Erst nach dem
 * Speichern aufrufen, sonst lädt der Browser den alten Stand.
 */
export const notifyUsers = (redis: Publisher, userIds: string[], event: RealtimeEvent) =>
  Promise.all(userIds.map((id) => redis.publish(userChannel(id), JSON.stringify(event))));
