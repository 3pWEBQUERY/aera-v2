import type { Feature } from '@aera/core/onboarding';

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
  analytics_consent: boolean;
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
export interface ApiImage {
  media_id: string;
  url: string;
  width: number | null;
  height: number | null;
  alt: string | null;
}
export interface Offer {
  kind: 'tier' | 'tips' | 'skip';
  tier_name?: string;
  monthly_price?: { amount_minor: number; currency: string };
}
export type GuardianStatus = 'not_required' | 'required' | 'requested' | 'granted' | 'declined';
export interface Onboarding {
  step: number;
  completed: boolean;
  name: string | null;
  handle: string | null;
  birth_date: string | null;
  creator_types: string[];
  features: { key: Feature; enabled: boolean; available: boolean }[];
  avatar: ApiImage | null;
  cover: ApiImage | null;
  accent_color: string | null;
  offer: Offer | null;
  guardian_consent_status: GuardianStatus;
  from_patreon: boolean;
}
export interface HandleCheck {
  handle: string;
  available: boolean;
  reason: 'taken' | 'reserved' | 'invalid' | null;
  suggestions: string[];
}
export interface GuardianConsent {
  guardian_name: string;
  guardian_email: string;
}
