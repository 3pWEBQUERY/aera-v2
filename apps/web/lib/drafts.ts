const texts = new Map<string, string>();
const kept = (id: string) => `aera-entwurf:${id}`;

/** Angefangene Nachrichten je Gespräch, damit ein Blick in ein anderes nichts verwirft. */
export const drafts = {
  get: (id: string) => texts.get(id) ?? '',
  set: (id: string, text: string) => void texts.set(id, text),
  /** TWINT und die Bank führen von der Seite weg. Scheitert dort die Zahlung, soll der Text noch da sein. */
  keep(id: string, text: string) {
    texts.set(id, text);
    try {
      sessionStorage.setItem(kept(id), text);
    } catch {
      // Ohne Speicher bleibt der Text wenigstens in dieser Seite.
    }
  },
  /** Der Text aus dieser Seite, sonst der vor der Zahlung aufbewahrte. */
  restore(id: string) {
    try {
      return texts.get(id) || (sessionStorage.getItem(kept(id)) ?? '');
    } catch {
      return texts.get(id) ?? '';
    }
  },
  forget(id: string) {
    texts.delete(id);
    try {
      sessionStorage.removeItem(kept(id));
    } catch {
      // Dann war auch nichts aufbewahrt.
    }
  },
};
