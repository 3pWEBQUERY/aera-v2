-- Der Creator sieht, warum seine Seite abgelehnt ist; die Nachricht dazu geht je Entscheid nur einmal raus. [A-1]
alter table creators add column review_reason text;
alter table creators add column review_notified_at timestamptz;
