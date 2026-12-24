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
  },
};
