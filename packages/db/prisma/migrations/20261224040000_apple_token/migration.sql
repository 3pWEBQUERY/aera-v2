-- Apple verlangt, den Zugang beim Löschen eines Kontos zu widerrufen. Dafür braucht es das Token der letzten Anmeldung. [F-1, F-7]
alter table oauth_accounts add column refresh_token_encrypted bytea;
comment on column oauth_accounts.refresh_token_encrypted is 'Nur bei Apple und nur zum Widerrufen. Verschlüsselt mit einem Schlüssel aus APPLE_PRIVATE_KEY.';
