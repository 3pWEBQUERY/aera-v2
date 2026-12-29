import type { Price } from './types';

export interface OfferOption {
  kind: 'product' | 'tier';
  id: string;
  name: string;
  price: Price & { id: string };
}
export interface OfferView {
  state: 'choice' | 'offer' | 'ended';
  participating: boolean;
  offer: (OfferOption & { title: string; text: string; measured: boolean }) | null;
}

export type Side = 'a' | 'b';
export interface OfferResult extends Pick<Price, 'currency' | 'amount_minor' | 'billing_interval'> {
  title: string;
  text: string;
  name: string;
  available: boolean;
  visits: number;
  buyers: number;
  revenue_minor: number;
}
export interface OfferTest {
  id: string;
  name: string;
  url: string;
  created_at: string;
  ended_at: string | null;
  winner: Side | null;
  a: OfferResult;
  b: OfferResult;
}
export interface OfferTestsData {
  live: boolean;
  items: OfferTest[];
  options: OfferOption[];
}
