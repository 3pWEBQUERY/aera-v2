-- Anker im Bild und Vergrösserung in Prozent. Bisherige Titelbilder bleiben zentriert.
alter table creators
  add column cover_x double precision not null default 50 check (cover_x between 0 and 100),
  add column cover_y double precision not null default 50 check (cover_y between 0 and 100),
  add column cover_zoom smallint not null default 100 check (cover_zoom between 100 and 400);
