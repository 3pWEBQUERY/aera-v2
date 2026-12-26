import type { Book } from '@aera/core/fm';
import { notFound } from 'next/navigation';
import { Brand } from '@/components/brand';
import { Cards } from '@/components/fm/common';
import { getMessages, serverApi } from '@/lib/server';
import { webOrigin } from '@/lib/config';
import { headers } from 'next/headers';
export default async function Page() {
  const index = await serverApi<{ enabled: boolean; items: Book[] }>('/fm/index');
  if (!index?.enabled) notFound();
  const { fm: t } = await getMessages();
  const fm = (await headers()).get('host')?.startsWith('fm.');
  return (
    <main id="inhalt" className="fm fm-public fm-stack">
      <div className="fm-bar">
        <Brand />
        <a className="btn" href={webOrigin() + '/mein-heft'}>
          {t.mine}
        </a>
      </div>
      <div className="fm-mast">
        <small>FOOTBALL MANAGER · 26 / 27</small>
        <h1>{t.directory}</h1>
      </div>
      <Cards books={index.items} base={fm ? '.' : ''} />
    </main>
  );
}
