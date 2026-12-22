import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { accountSection } from '@/lib/account';
import { getMessages, requireUser } from '@/lib/server';

interface Props {
  params: Promise<{ bereich?: string[] }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = (await getMessages()).account;
  const section = accountSection((await params).bereich?.[0]);
  return { title: section ? `${t.sections[section]} · ${t.title}` : t.title };
}

/** Prüft Adresse und Anmeldung. Den Inhalt zeigt das Layout. */
export default async function Page({ params }: Props) {
  const { bereich = [] } = await params;
  if (bereich.length > 1 || (bereich[0] && !accountSection(bereich[0]))) notFound();
  await requireUser(['/konto', ...bereich].join('/'));
  return null;
}
