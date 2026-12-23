-- Ohne eigene Regel schreiben Follower und Mitglieder. Nur Mitglieder hiess auf Seiten ohne kaufbare Stufe: niemand. [D-1]
alter table inbox_settings alter column who_can_write set default 'followers';
