import { redirect } from 'next/navigation';
import { requireStaff } from '@/lib/admin';

export default async function Page() {
  await requireStaff('/admin');
  redirect('/admin/meldungen');
}
