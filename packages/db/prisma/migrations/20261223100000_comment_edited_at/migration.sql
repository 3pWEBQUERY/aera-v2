-- updated_at ändert sich auch beim Anpinnen und Verbergen; «bearbeitet» gilt nur für den Text. [I-7]
alter table comments add column edited_at timestamptz;
