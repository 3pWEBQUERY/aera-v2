-- Schalter für den Notfall. Was hier fehlt, gilt als eingeschaltet. Die Schlüssel stehen in packages/core/src/flags.ts. [A-9]
insert into feature_flags (key, description, enabled) values
  ('creator_sign_up', 'Neue Creator-Seiten anlegen', true),
  ('checkout', 'Käufe, Mitgliedschaften und Trinkgeld', true),
  ('uploads', 'Bilder, Audio und Dateien hochladen', true),
  ('comments', 'Kommentare schreiben', true);
