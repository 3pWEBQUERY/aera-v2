-- Farben der Oberfläche je Konto; auto folgt dem Gerät.
alter table users add column color_mode text not null default 'auto' check (color_mode in ('light', 'dark', 'auto'));
-- Ansicht der Creator-Seite: Bild neben dem Inhalt oder breites Titelbild mit Reitern. [S-4]
alter table themes add column layout text not null default 'split' check (layout in ('split', 'banner'));
