import { Legal, legalMetadata } from '@/components/legal';

export const generateMetadata = legalMetadata('inhaltsrichtlinie');

export default function Page() {
  return <Legal page="inhaltsrichtlinie" />;
}
