/** Genügt für die Frage, ob etwas ungelesen ist. */
export const UNREAD_PATH = '/conversations?as=creator&filter=unread&limit=1';

export type Side = 'fan' | 'creator';
export const inboxPath = { fan: '/postfach', creator: '/studio/postfach' };
