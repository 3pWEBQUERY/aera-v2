-- Die Karten der Beiträge zeigen neu von Anfang an alle Angaben (packages/core/src/post-display.ts). [S-4]
-- Gespeichert wird immer die ganze Anzeige. Eine leere Liste ist darum der bisherige Startwert, keine eigene Wahl.
update themes
   set post_display = jsonb_set(
         post_display, '{details}',
         '["author", "date", "excerpt", "type", "price", "reactions", "comments", "tags"]')
 where post_display -> 'details' = '[]';
