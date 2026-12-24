-- Der Creator wählt ein Paket mit Profilbildern für Mitglieder ohne eigenes Bild. Leer: Es bleiben die Anfangsbuchstaben.
alter table creators add column avatar_pack text
  check (avatar_pack in ('glow', 'collage', 'heroes', 'doodles', 'monsters'));
