-- Unter 18 lautet das Auszahlungskonto auf die gesetzliche Vertretung. Den Weg zu Stripe bekommt sie per E-Mail. [ON-10]
alter table login_tokens drop constraint login_tokens_purpose_check;
alter table login_tokens add constraint login_tokens_purpose_check
  check (purpose in ('sign_in', 'verify_email', 'guest_access', 'guardian_consent', 'guardian_payout'));
