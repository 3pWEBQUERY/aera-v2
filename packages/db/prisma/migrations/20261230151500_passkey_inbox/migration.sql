-- Only an authenticated ciphertext. Neither the passkey PRF result nor the private keys leave the client.
CREATE TABLE inbox_passkey_copies (
    passkey_id uuid PRIMARY KEY REFERENCES passkeys(id) ON DELETE CASCADE,
    kid text NOT NULL REFERENCES inbox_keys(kid) ON DELETE CASCADE,
    envelope text NOT NULL CHECK (char_length(envelope) BETWEEN 160 AND 4096)
);
CREATE INDEX inbox_passkey_copies_kid_idx ON inbox_passkey_copies(kid);
