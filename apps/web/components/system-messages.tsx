import { getMessages, serverApi } from '@/lib/server';
import type { SystemMessage } from '@/lib/types';

/** Hinweise von Ovateo über jeder Seite. Antwortet die API nicht, bleibt die Seite trotzdem benutzbar. */
export async function SystemMessages() {
  const [t, result] = await Promise.all([
    getMessages(),
    serverApi<{ items: SystemMessage[] }>('/system-messages').catch(() => null),
  ]);
  if (!result?.items.length) return null;
  return (
    <aside className="system-messages" aria-label={t.systemMessages}>
      {result.items.map((item) => (
        <p key={item.id} className={item.severity}>
          {item.body}
        </p>
      ))}
    </aside>
  );
}
