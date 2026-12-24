-- Der Ausschnitt eines Clips kann den Personen im Bild folgen. Fertige Clips bleiben, wie sie sind.
alter table highlight_clips
  drop constraint highlight_clips_framing_check,
  add constraint highlight_clips_framing_check check (framing in ('follow', 'fill', 'fit')),
  alter column framing set default 'follow';
comment on column highlight_clips.focus is 'Welcher Teil eines breiten Bildes zu sehen ist: 0 ganz links, 100 ganz rechts. Folgt der Ausschnitt den Personen, gilt es dort, wo niemand zu sehen ist.';
