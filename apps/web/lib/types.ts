/** Auszug aus docs/spec/openapi.yaml. */
export interface User {
  id: string;
  email: string;
  display_name: string | null;
  locale: 'de' | 'en';
  time_zone: string;
  creator_id: string | null;
  mfa_enabled: boolean;
  mfa_verified: boolean;
  mfa_methods: ('totp' | 'passkey')[];
  mfa_required: boolean;
}
export interface Passkey {
  id: string;
  label: string | null;
  last_used_at: string | null;
  created_at: string;
}
export interface Session {
  id: string;
  user_agent: string | null;
  ip: string | null;
  current: boolean;
  last_seen_at: string;
  created_at: string;
}
export interface Page<T> {
  items: T[];
  next_cursor: string | null;
}
export interface Providers {
  apple: boolean;
  google: boolean;
}
export interface MfaSetup {
  otpauth_url: string;
  recovery_codes: string[];
}
