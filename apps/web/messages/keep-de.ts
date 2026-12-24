/** Texte zu «Mitglieder halten» (B-4 bis B-8). */
export const keepDe = {
  keep: {
    welcome: {
      title: 'Willkommen',
      text: 'Neue Mitglieder bekommen diese Nachrichten von dir automatisch ins Postfach.',
      on: 'Automatisch verschicken',
      onText: 'Gilt für alle, die ab jetzt Mitglied werden.',
      suggestion:
        'Hallo {name}, schön, bist du dabei! Schau dich in Ruhe um. Wenn du etwas wissen willst, antworte einfach hier.',
      when: (n: number) => `Zeitpunkt der ${n}. Nachricht`,
      delay: (hours: number) =>
        hours === 0
          ? 'Sofort nach dem Beitritt'
          : hours % 24
            ? `Nach ${hours} Stunden`
            : hours === 24
              ? 'Nach einem Tag'
              : `Nach ${hours / 24} Tagen`,
      message: (n: number) => `${n}. Nachricht`,
      remove: (n: number) => `${n}. Nachricht entfernen`,
      add: 'Weitere Nachricht',
      hint: '{name} wird durch den Namen des Mitglieds ersetzt. Wer schon einmal Mitglied war, bekommt die Nachrichten nicht nochmals.',
      missing: 'Schreib zuerst mindestens eine Nachricht.',
      empty: 'Eine Nachricht ist noch leer. Schreib etwas oder entferne sie.',
      save: 'Willkommen speichern',
      saved: 'Gespeichert. Neue Mitglieder bekommen ab jetzt diese Nachrichten.',
      savedOff: 'Gespeichert. Es wird nichts verschickt, bis du es einschaltest.',
    },
    annual: {
      title: 'Jahresabo anbieten',
      text: 'Wer zwei Monate bezahlt hat, sieht unter seinen Mitgliedschaften, was der Jahrespreis spart, und bekommt dazu einmal eine E-Mail.',
      on: 'Automatisch anbieten',
      onText: 'Gilt für Stufen, deren Jahrespreis unter zwölf Monatspreisen liegt.',
      saved: 'Das Jahresabo wird angeboten.',
      savedOff: 'Das Jahresabo wird nicht mehr angeboten.',
    },
    winBack: {
      title: 'Frühere Mitglieder zurückholen',
      text: 'Wer nicht mehr Mitglied ist, bekommt zu diesen Zeitpunkten eine E-Mail mit einem persönlichen Rabatt.',
      after: (days: number) => `${days} Tage nach dem Ende`,
      fields: {
        percent: 'Rabatt',
        none: 'Kein Angebot',
        months: 'Dauer',
        month: (n: number) => (n === 1 ? 'Ein Monat' : `${n} Monate`),
      },
      hint: 'Ein Angebot gilt 14 Tage und auf Monatspreise. Es geht nur an Personen, die ab jetzt oder in den letzten Tagen so lange weg sind, und höchstens einmal in zwölf Monaten lässt es sich einlösen.',
      save: 'Angebote speichern',
      saved: 'Gespeichert. Die Angebote gehen automatisch hinaus.',
      savedOff: 'Gespeichert. Es gehen keine Angebote hinaus.',
    },
  },
};
