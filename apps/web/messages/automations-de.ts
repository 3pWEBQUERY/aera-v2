import type { Trigger } from '@aera/core/automations';

const delay = (hours: number) =>
  hours === 0
    ? 'sofort'
    : hours === 1
      ? 'nach einer Stunde'
      : hours % 24
        ? `nach ${hours} Stunden`
        : hours === 24
          ? 'nach einem Tag'
          : `nach ${hours / 24} Tagen`;
const upper = (text: string) => text[0]!.toUpperCase() + text.slice(1);

/** Eigene Automationen (ST-8). */
export const automationsDe = {
  automations: {
    title: 'Automationen',
    lead: 'Du sagst, was bei welchem Anlass geschehen soll. Den Rest erledigt Ovateo, auch wenn du nicht da bist.',
    inboxOff:
      'Dein Postfach ist ausgeschaltet. Solange werden keine Nachrichten verschickt. Einschalten kannst du es in den Einstellungen.',
    add: 'Neue Automation',
    edit: 'Automation ändern',
    ideas: 'Womit möchtest du beginnen?',
    ideasText: 'Nimm einen Vorschlag und passe ihn an, oder beginne mit einer leeren Automation.',
    use: 'Verwenden',
    useIdea: (name: string) => `«${name}» verwenden`,
    templates: [
      {
        name: 'Für Trinkgeld danken',
        trigger: 'tipped',
        delay_hours: 0,
        text: 'Hallo {name}, vielen Dank für dein Trinkgeld! Das hilft mir sehr.',
      },
      {
        name: 'Nach dem Kauf nachfragen',
        trigger: 'purchased',
        delay_hours: 72,
        text: 'Hallo {name}, gefällt dir, was du gekauft hast? Wenn etwas nicht klappt, antworte einfach hier.',
      },
      {
        name: 'Bei einer Kündigung nachfragen',
        trigger: 'member_canceling',
        delay_hours: 24,
        text: 'Hallo {name}, schade, dass du gehst. Magst du mir sagen, was dir gefehlt hat?',
      },
    ] satisfies { name: string; trigger: Trigger; delay_hours: number; text: string }[],
    triggers: {
      member_started: 'Jemand wird Mitglied',
      member_canceling: 'Ein Mitglied kündigt',
      member_ended: 'Eine Mitgliedschaft endet',
      followed: 'Jemand folgt dir',
      purchased: 'Jemand kauft etwas',
      tipped: 'Jemand gibt Trinkgeld',
    } satisfies Record<Trigger, string> as Record<Trigger, string>,
    /** Vorgeschlagener Name einer neuen Automation. */
    names: {
      member_started: 'Neues Mitglied',
      member_canceling: 'Kündigung',
      member_ended: 'Ende der Mitgliedschaft',
      followed: 'Neuer Follower',
      purchased: 'Kauf',
      tipped: 'Trinkgeld',
    } satisfies Record<Trigger, string> as Record<Trigger, string>,
    hints: {
      member_started:
        'Deine Begrüssung für neue Mitglieder findest du unter «Mitglieder halten». Beides läuft nebeneinander.',
      member_canceling: 'Zählt, sobald jemand kündigt. Die bezahlte Zeit läuft dann noch.',
      member_ended: 'Zählt, wenn der Zugang wirklich endet. Wer vorher wieder beitritt, ist ausgenommen.',
      followed: 'Zählt je Person nur beim ersten Mal. Wer durch einen Kauf folgt, zählt nicht.',
      purchased: 'Gilt für Beiträge zum Einzelpreis und Produkte. Erstattete Käufe zählen nicht.',
      tipped: 'Zählt, sobald die Zahlung eingegangen ist.',
    } satisfies Record<Trigger, string> as Record<Trigger, string>,
    when: (trigger: string, only: string[]) => (only.length ? `${trigger} (${only.join(', ')})` : trigger),
    then: (hours: number, what: string) => `${delay(hours)} ${what}`,
    messageStep: 'eine Nachricht',
    accessStep: (name: string) => `Zugang zu «${name}»`,
    gone: 'Nicht mehr verfügbar',
    runs: ({ done, waiting, failed }: { done: number; waiting: number; failed: number }) =>
      [
        done === 1 ? '1 Schritt ausgeführt' : `${done} Schritte ausgeführt`,
        ...(waiting ? [`${waiting} geplant`] : []),
        ...(failed ? [`${failed} gescheitert`] : []),
      ].join(' · '),
    toggle: (name: string) => `${name} einschalten`,
    turnedOn: 'Automation eingeschaltet',
    turnedOff: 'Automation ausgeschaltet. Geplantes wird nicht mehr ausgeführt.',
    change: (name: string) => `${name} ändern`,
    remove: (name: string) => `${name} löschen`,
    removeTitle: (name: string) => `«${name}» löschen?`,
    removeText: (waiting: number) =>
      waiting
        ? `${waiting === 1 ? 'Ein geplanter Schritt wird' : `${waiting} geplante Schritte werden`} nicht mehr ausgeführt. Was schon geschehen ist, bleibt.`
        : 'Was schon geschehen ist, bleibt.',
    removeAction: 'Löschen',
    removed: 'Automation gelöscht',
    full: (limit: number) => `Mehr als ${limit} Automationen gehen nicht. Lösche zuerst eine.`,

    name: 'Name',
    nameHint: 'Nur für dich, niemand sonst sieht ihn.',
    nameMissing: 'Gib der Automation einen Namen.',
    ifTitle: 'Wenn',
    trigger: 'Anlass',
    tiers: 'Nur bei diesen Stufen',
    tiersHint: 'Ohne Auswahl gilt es für alle Stufen.',
    item: 'Was gekauft wird',
    anyItem: 'Irgendetwas',
    once: 'Nur beim ersten Mal',
    onceText: 'Geschieht je Person einmal, auch wenn der Anlass wiederkehrt.',
    thenTitle: 'Dann',
    step: (n: number) => `${n}. Schritt`,
    removeStep: (n: number) => `${n}. Schritt entfernen`,
    addStep: 'Weiterer Schritt',
    types: { message: 'Nachricht ins Postfach', access: 'Zugang schenken' },
    delayOf: (n: number) => `Zeitpunkt des ${n}. Schritts`,
    delay: (hours: number) => upper(delay(hours)),
    text: (n: number) => `Nachricht im ${n}. Schritt`,
    textHint: '{name} wird durch den Namen der Person ersetzt.',
    textMissing: 'Schreib noch eine Nachricht.',
    accessTo: (n: number) => `Zugang im ${n}. Schritt`,
    accessHint: 'Die Person erfährt davon nur, wenn du ihr auch eine Nachricht schickst.',
    accessMissing: 'Wähle, wozu die Person Zugang bekommt. Es muss veröffentlicht sein.',
    daysOf: (n: number) => `Dauer des Zugangs im ${n}. Schritt`,
    forever: 'Unbefristet',
    days: (n: number) => (n === 365 ? 'Ein Jahr' : `${n} Tage`),
    on: 'Eingeschaltet',
    onText: 'Gilt für alles, was ab jetzt geschieht.',
    saved: 'Automation gespeichert',
    savedOff: 'Gespeichert. Es geschieht nichts, bis du sie einschaltest.',
  },
};
