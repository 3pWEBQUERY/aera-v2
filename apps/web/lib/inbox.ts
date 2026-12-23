/** Genügt für die Frage, ob etwas ungelesen ist. */
export const unreadPath = (side: Side) => `/conversations?as=${side}&filter=unread&limit=1`;

export type Side = 'fan' | 'creator';
export const inboxPath = { fan: '/postfach', creator: '/studio/postfach' };
