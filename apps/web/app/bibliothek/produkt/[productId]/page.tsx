import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { creatorUrl } from '@aera/core/page';
import { Brand } from '@/components/brand';
import { LicenseKeys } from '@/components/license-keys';
import { FileDownload } from '@/components/post-media';
import { webOrigin } from '@/lib/config';
import { imagePath } from '@/lib/images';
import { getMessages, getUser, requireUser, serverApi } from '@/lib/server';
import type { ProductDelivery } from '@/lib/types';

interface Props {
  params: Promise<{ productId: string }>;
}
const load = cache(async (id: string) => {
  if (!/^[\da-f-]{36}$/i.test(id)) notFound();
  const path = `/bibliothek/produkt/${id}`;
  if ((await getUser())?.mfa_required) await requireUser(path);
  const delivery = await serverApi<ProductDelivery>(`/products/${id}/delivery`);
  // Gäste sehen ihren Kauf ohne Konto. Wer gar nicht angemeldet ist, meldet sich zuerst an.
  if (!delivery) await requireUser(path);
  return delivery ?? notFound();
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await load((await params).productId)).name };
}

/** Dateien und Schlüssel eines gekauften Produkts. Liegt auf der Hauptdomain und hängt nicht an der Seite des Creators. */
export default async function Page({ params }: Props) {
  const product = await load((await params).productId);
  const { creator, files, license_keys: keys } = product;
  const t = (await getMessages()).site;
  return (
    <>
      <header className="mast">
        <Brand />
      </header>
      <main id="inhalt" className="column">
        <section className="panel">
          <div className="inner delivery">
            {product.cover && <img src={imagePath(product.cover)} alt="" />}
            <div>
              <h1>{product.name}</h1>
              <p className="sub">
                <a href={creatorUrl(webOrigin(), creator.handle)}>{t.deliveryFrom(creator.name)}</a>
              </p>
            </div>
            {product.kind === 'license_key' && (
              <>
                <h2>{t.yourKeys(keys.length || 1)}</h2>
                {keys.length ? <LicenseKeys keys={keys} /> : <p>{t.keyWaits}</p>}
              </>
            )}
            {files.length > 0 && (
              <>
                <h2>{t.yourFiles}</h2>
                {files.map((file) => (
                  <FileDownload key={file.id} media={file} />
                ))}
              </>
            )}
          </div>
        </section>
      </main>
    </>
  );
}
