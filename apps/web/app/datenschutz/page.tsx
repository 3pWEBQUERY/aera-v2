import { Legal, legalMetadata } from '@/components/legal';

export const generateMetadata = legalMetadata('datenschutz');

export default function Page() {
  return <Legal page="datenschutz" />;
}
