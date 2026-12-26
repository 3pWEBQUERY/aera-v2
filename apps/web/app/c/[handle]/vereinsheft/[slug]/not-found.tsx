import NotFound from '@/app/not-found';
import { Gate } from '@/components/gate';
import { webOrigin } from '@/lib/config';
import { getMessages, serverApi } from '@/lib/server';

export default async function MagazineNotFound() {
  const status = await serverApi<{ enabled: boolean }>('/fm/index?status=1', 'null');
  if (!status?.enabled) return <NotFound />;
  const { fm: t } = await getMessages();
  return (
    <Gate>
      <h1>{t.title}</h1>
      <p className="lead">{t.issueUnavailable}</p>
      <a className="btn primary" href={webOrigin() + '/fm'}>
        {t.directory}
      </a>
    </Gate>
  );
}
