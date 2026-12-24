import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Plan } from '@/components/studio/plan';
import { loadArea } from '@/lib/area';
import { stripeKey } from '@/lib/config';
import { getMessages } from '@/lib/server';
import { loadPlan, loadPlanOffers } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.tariff.title };
}

export default async function Page() {
  // Zuerst: Ein Teammitglied leitet das weiter, bevor es an fehlenden Rechten scheitert.
  const data = await loadArea('/studio/tarif');
  const [plan, offers] = await Promise.all([loadPlan(), loadPlanOffers()]);
  return (
    <AreaProvider data={data}>
      <Plan plan={plan} offers={offers} stripeKey={stripeKey()} />
    </AreaProvider>
  );
}
