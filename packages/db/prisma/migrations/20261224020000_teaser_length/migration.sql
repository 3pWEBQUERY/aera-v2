-- Die Länge des Anrisses wirkt ab jetzt (M-7). Bisher war sie nur gespeichert; damit an bestehenden Beiträgen nichts
-- von selbst lesbar wird, beginnt sie überall bei null.
alter table creators alter column preview_defaults
  set default '{"blur": "medium", "teaser_length": 0, "show": ["title", "date", "media_count", "duration", "comment_count"]}';
update creators set preview_defaults = jsonb_set(preview_defaults, '{teaser_length}', '0');
update posts set preview_settings = jsonb_set(preview_settings, '{teaser_length}', '0')
where preview_settings is not null;
