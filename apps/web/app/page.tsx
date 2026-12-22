import { redirect } from 'next/navigation';
import { getUser } from '@/lib/server';

export default async function Home() {
  redirect((await getUser()) ? '/konto' : '/anmelden');
}
