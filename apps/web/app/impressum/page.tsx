import { Legal, legalMetadata } from '@/components/legal';

export const generateMetadata = legalMetadata('impressum');

export default function Page() {
  return <Legal page="impressum" />;
}
