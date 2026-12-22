import type { Metadata } from 'next';
import { Account } from '@/components/account';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { Page as ApiPage, Passkey, Session } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).account.title };
}

export default async function Page() {
  const user = await requireUser('/konto');
  const [passkeys, sessions] = await Promise.all([
    serverApi<ApiPage<Passkey>>('/me/passkeys?limit=100'),
    serverApi<ApiPage<Session>>('/me/sessions?limit=10'),
  ]);
  const empty = { items: [], next_cursor: null };
  return (
    <Account user={user} passkeys={(passkeys ?? empty).items} sessions={sessions ?? empty} now={Date.now()} />
  );
}
