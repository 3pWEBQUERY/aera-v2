import { Legal, legalMetadata } from '@/components/legal';

export const generateMetadata = legalMetadata('nutzungsbedingungen');

export default function Page() {
  return <Legal page="nutzungsbedingungen" />;
}
