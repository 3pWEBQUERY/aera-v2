-- Befristete Aktionen sind Rabatte ohne Code: Sie gelten von selbst und haben immer ein Ende. [E-10]
alter table promo_codes
  alter column code drop not null,
  add column name text check (char_length(name) between 1 and 60),
  add constraint promo_codes_sale_check check ((code is null) = (name is not null)),
  add constraint promo_codes_sale_ends_check check (code is not null or ends_at is not null);
comment on column promo_codes.name is 'Name einer Aktion ohne Code. Sie gilt für alle und ist je Person nicht begrenzt. [E-10]';
