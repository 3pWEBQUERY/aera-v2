/** Rollen bei Discord: Einstellungen im Studio und Beitritt für Mitglieder. */
export const discordDe = {
  discord: {
    title: 'Discord',
    connect: 'Server verbinden',
    intro:
      'Verbinde deinen Server bei Discord. Wer Mitglied wird, bekommt dort von selbst die Rolle zu seiner Stufe und verliert sie, wenn die Mitgliedschaft endet.',
    permissions:
      'Discord fragt dich nach zwei Rechten für unseren Bot: Rollen verwalten und Personen einladen. Nachrichten liest er nicht. Ausserdem zeigt Discord uns deinen Benutzernamen, den speichern wir nicht.',
    notReady: 'Discord lässt sich hier im Moment nicht verbinden.',
    connected: 'Dein Server ist verbunden. Ordne jetzt jeder Stufe eine Rolle zu.',
    failed: {
      abgelaufen: 'Das hat zu lange gedauert. Versuche es nochmals.',
      abgebrochen: 'Du hast das Verbinden abgebrochen.',
      anbieter: 'Discord hat nicht richtig geantwortet. Versuche es in ein paar Minuten nochmals.',
      vergeben: 'Dieser Server ist schon mit einer anderen Seite verbunden. Trenne ihn zuerst dort.',
    },
    active: 'Verbunden',
    disconnected: 'Getrennt',
    disconnectedText:
      'Unser Bot ist nicht mehr auf deinem Server. Verbinde ihn neu, deine Zuordnung der Rollen bleibt.',
    reconnect: 'Neu verbinden',
    members: (count: number) =>
      count === 0
        ? 'Noch kein Mitglied ist beigetreten'
        : count === 1
          ? 'Ein Mitglied ist beigetreten'
          : `${count} Mitglieder sind beigetreten`,
    options: (name: string) => `Optionen für ${name}`,
    remove: 'Trennen',
    removeTitle: (name: string) => `«${name}» trennen?`,
    removeText:
      'Der Bot verlässt deinen Server. Bereits vergebene Rollen bleiben dort, bis du sie selbst entfernst.',
    removed: 'Server getrennt',
    roles: 'Rolle je Stufe',
    rolesText:
      'Deine Mitglieder treten über «Mitgliedschaften» in ihrem Konto bei. Änderungen hier gelten nach wenigen Minuten auch für alle, die schon dort sind.',
    noTiers: 'Du hast noch keine Stufe.',
    toOffers: 'Stufe anlegen',
    noRole: 'Keine Rolle',
    tooHigh: (role: string) => `${role} (steht über unserem Bot)`,
    order:
      'Eine Rolle fehlt oder lässt sich nicht wählen? Ziehe bei Discord unter «Servereinstellungen», «Rollen» die Rolle unseres Bots über sie und lade diese Seite neu.',
    gone: (role: string) => `Die Rolle «${role}» gibt es bei Discord nicht mehr. Wähle eine andere.`,
    refused: (role: string) =>
      `Discord lässt uns die Rolle «${role}» nicht vergeben. Ziehe dort die Rolle unseres Bots über sie und speichere nochmals.`,
    noAnswer: 'Discord antwortet gerade nicht. Lade die Seite in ein paar Minuten neu, um Rollen zu ändern.',
  },
  myDiscord: {
    title: 'Discord',
    text: 'Zu deiner Mitgliedschaft gehört ein Platz auf diesen Servern. Beim Beitreten meldest du dich bei Discord an. Wir speichern nur deinen Namen und deine Kennung dort.',
    join: 'Beitreten',
    joinOf: (server: string) => `${server} beitreten`,
    joined: 'Beigetreten',
    account: (name: string) => `Dein Konto bei Discord: ${name}`,
    unlink: 'Trennen',
    unlinkOf: 'Discord trennen',
    unlinkTitle: 'Discord trennen?',
    unlinkText:
      'Du verlierst auf allen Servern die Rollen, die du über deine Mitgliedschaften bekommen hast.',
    unlinked: 'Discord getrennt',
    welcome: 'Du bist auf dem Server. Deine Rolle siehst du bei Discord.',
    failed: {
      abgelaufen: 'Das hat zu lange gedauert. Versuche es nochmals.',
      abgebrochen: 'Du hast den Beitritt abgebrochen.',
      anbieter: 'Discord hat nicht richtig geantwortet. Versuche es in ein paar Minuten nochmals.',
      kein_zugang: 'Für diesen Server brauchst du eine laufende Mitgliedschaft mit der passenden Stufe.',
      konto_vergeben:
        'Dieses Konto bei Discord ist schon mit einem anderen Konto hier verknüpft. Trenne es zuerst dort.',
      gesperrt: 'Du bist auf diesem Server gesperrt. Wende dich an den Creator.',
      zu_viele: 'Du bist bei Discord schon auf so vielen Servern, wie erlaubt sind. Verlasse zuerst einen.',
      beitritt: 'Der Beitritt hat nicht geklappt. Versuche es in ein paar Minuten nochmals.',
    },
  },
};
