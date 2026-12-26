import type { Directory, PublicPart, SecretFile } from '@aera/core/group-seal';
import type { ApiImage, Conversation, Message, Page } from './types';

export const unreadPath = (side: Side) => `/conversations?as=${side}&filter=unread&limit=1&groups=1`;
export type Side = 'fan' | 'creator';
export const inboxPath = { fan: '/postfach', creator: '/studio/postfach' };
export interface GroupRow {
  id: string;
  name: string;
  icon: string;
  creator: string;
  updated_at: string;
  invited: boolean;
  muted: boolean;
  unread: number;
  body: string | null;
  seq: number | null;
  deleted: boolean | null;
  encrypted: boolean;
}
export type InboxPage = Page<Conversation> & { groups?: GroupRow[] };
export const hasUnread = (page: InboxPage | null) => Boolean(page?.items.length || page?.groups?.length);
export interface Contact {
  id: string;
  name: string | null;
  avatar: ApiImage | null;
}
export interface Signed {
  seal: string | null;
  sender: PublicPart | null;
}
export interface GroupPost extends Signed {
  revision: number;
  reply_seq: number | null;
  recipients?: string[];
  privateFiles?: SecretFile[];
  locked?: boolean;
  id: string;
  seq: number;
  author: string | null;
  mine: boolean;
  from_creator: boolean;
  created_at: string;
  body: string | null;
  edited: boolean;
  deleted: boolean;
  reply: { seq: number; body: string | null } | null;
  reactions: (Signed & { emoji: string; mine: boolean })[];
  attachments: Message['attachments'];
}
export interface Group {
  security: (Directory & { owner: string }) | null;
  id: string;
  name: string;
  icon: string;
  description: string;
  only_admins: boolean;
  admin: boolean;
  creator: string;
  invited: boolean;
  muted: boolean;
  enabled: boolean;
  members: (Omit<Contact, 'id'> & { id: string | null; pending: boolean; me: boolean })[];
  items: GroupPost[];
  last: number;
  more: boolean;
}
