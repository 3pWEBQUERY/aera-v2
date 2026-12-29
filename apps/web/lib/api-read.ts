/** Ein Zeitbudget für Verbindungsaufbau, Wiederholungen und den vollständigen Antworttext. */
export async function readApi(url: string, headers: Record<string, string>, optional: boolean) {
  const budget = optional ? 1_500 : 15_000;
  const deadline = Date.now() + budget;
  const signal = AbortSignal.timeout(budget);
  for (;;) {
    let response: Response | undefined;
    try {
      response = await fetch(url, { headers, cache: 'no-store', signal });
      if (response.ok) return { status: response.status, data: (await response.json()) as unknown };
      await response.body?.cancel();
      if (optional || ![502, 503, 504].includes(response.status)) return { status: response.status };
    } catch (error) {
      // Keine fehlerhaften Nutzdaten, Abbrüche oder unvollständigen Antworten wiederholen.
      if (response || optional || signal.aborted || Date.now() + 500 >= deadline) throw error;
    }
    if (response && Date.now() + 500 >= deadline) return { status: response.status };
    await new Promise((resolve) => setTimeout(resolve, 500));
    signal.throwIfAborted();
  }
}
