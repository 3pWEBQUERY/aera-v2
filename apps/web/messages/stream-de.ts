/** Texte der Overlays und der bezahlten Nachricht im Stream. */
export const streamDe = {
  stream: {
    overlays: 'Overlays',
    overlaysIntro:
      'Zeig in deinem Stream, wer dich zuletzt unterstützt hat, wer am meisten gegeben hat, oder wie weit dein Finanzierungsziel ist. Jedes Overlay ist eine eigene Browser-Quelle.',
    add: 'Overlay anlegen',
    kinds: { recent: 'Letzte Unterstützer', top: 'Bestenliste', goal: 'Finanzierungsziel' },
    periods: { day: 'Letzte 24 Stunden', week: 'Letzte 7 Tage', month: 'Letzte 30 Tage', all: 'Seit Beginn' },
    recentTitle: 'Letzte Unterstützer',
    topTitle: {
      day: 'Top heute',
      week: 'Top der Woche',
      month: 'Top des Monats',
      all: 'Top-Unterstützer',
    },
    nobody: 'Jemand',
    nobodyYet: 'Noch niemand. Mach den Anfang!',
    editLabel: (name: string) => `${name} gestalten`,
    editTitle: 'Overlay gestalten',
    count: 'Anzahl Plätze',
    period: 'Zeitraum',
    showAmount: 'Beträge zeigen',
    showAmountRecent: 'Neben jedem Namen steht der Betrag.',
    showAmountTop: 'Neben jedem Namen steht die Summe in deiner Währung. Fans ohne Namen zählen nicht mit.',
    showAmountGoal: 'Ohne Beträge steht nur da, wie viel Prozent erreicht sind.',
    goalExample: 'Neues Mikrofon',
    goalNote:
      'Das Overlay zeigt das Ziel, das auf deiner Seite steht. Gibt es keines, bleibt es im Stream leer.',
    toGoal: 'Zum Finanzierungsziel',
    removeText: 'In OBS erscheint dieses Overlay nicht mehr. Das lässt sich nicht rückgängig machen.',
    linkText:
      'Kopiere ihn jetzt, später zeigen wir ihn nicht nochmals. Wer den Link hat, sieht dieses Overlay. Zeig ihn darum nicht im Stream.',
    steps: [
      'Füge in OBS oder Streamlabs unter «Quellen» eine Browser-Quelle hinzu.',
      'Setze den Link als URL ein, mit Breite 400 und Höhe 600.',
      'Schieb das Overlay an die passende Stelle. Es erneuert sich von selbst.',
    ],

    messages: 'Nachrichten im Stream',
    messagesIntro:
      'Das gilt für Nachrichten, die Fans zum Trinkgeld schreiben. Sie erscheinen im Alert, wenn deine Quelle sie zeigt.',
    approval: 'Erst nach Freigabe zeigen',
    approvalHint:
      'Der Alert wartet, bis du oder deine Moderation entscheidet. Abgelehnt läuft er ohne die Nachricht.',
    readAloud: 'Nachricht vorlesen',
    readAloudHint: 'Nach dem Ton liest eine Computerstimme den Text vor.',
    minimum: 'Nachricht ab diesem Betrag',
    minimumHint: 'Darunter läuft der Alert ohne die Nachricht. Leer heisst: immer mit Nachricht.',
    moderatorLink: 'Link für die Moderation',
    moderatorHint: 'Damit gibt jemand für dich Nachrichten frei, ohne Konto.',
    moderatorOn: 'Es gibt einen gültigen Link. Wir zeigen ihn nicht nochmals.',
    moderatorCreate: 'Link erstellen',
    moderatorRevoke: 'Sperren',
    moderatorRevoked: 'Der Link gilt nicht mehr.',
    moderatorRenew: 'Der bisherige Link gilt dann nicht mehr. Schick deiner Moderation den neuen.',
    moderatorText:
      'Kopiere ihn jetzt, später zeigen wir ihn nicht nochmals. Wer den Link hat, sieht wartende Nachrichten und entscheidet darüber. Gib ihn nur Personen, denen du vertraust.',
    pending: 'Warten auf Freigabe',
    nonePending: 'Gerade wartet keine Nachricht. Neue erscheinen hier von selbst.',
    approve: 'Freigeben',
    approveLabel: (name: string) => `Nachricht von ${name} freigeben`,
    reject: 'Ablehnen',
    rejectLabel: (name: string) => `Nachricht von ${name} ablehnen`,

    moderationTitle: (name: string) => `Nachrichten im Stream von ${name}`,
    moderationLead: 'Freigegebene Nachrichten erscheinen sofort. Abgelehnte sieht im Stream niemand.',
    moderationLoading: 'Nachrichten werden geladen …',
    moderationOffline: 'Gerade keine Verbindung. Wir versuchen es weiter.',
    moderationInvalid: 'Dieser Link gilt nicht mehr',
    moderationInvalidLead: 'Bitte die Person, die streamt, um einen neuen.',
  },
};
