import type { Metadata } from 'next';
import { BanNote, ForumCard, Tools } from '@/components/forum/overview';
import { ForumFrame } from '@/components/forum/parts';
import { ContentList } from '@/components/website/content';
import { SliderHeading } from '@/components/website/slider';
import { forumMetadata } from '@/lib/seo';
import { getMessages } from '@/lib/server';
import { loadSite } from '@/lib/site';
import { ForumMain, forumShared } from '../forum/shell';

interface Props {
  params: Promise<{ handle: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [page, { chat }] = await Promise.all([loadSite((await params).handle), getMessages()]);
  return forumMetadata(page, page.url, { title: chat.of(page.creator.name), path: '/chat' });
}

/** Alle Kanäle eines Creators (C-1). */
export default async function Page({ params }: Props) {
  const { shared, forums } = await forumShared((await params).handle, 'chat');
  const { page, links, t, locale } = shared;
  return (
    <ForumMain shared={shared}>
      <ForumFrame {...shared} path="/chat">
        <SliderHeading>
          <h1>{t.chat.of(page.creator.name)}</h1>
        </SliderHeading>
        <BanNote viewer={forums.viewer} t={t} locale={locale} />
        <Tools viewer={forums.viewer} links={links} t={t} chat />
        {forums.items.length ? (
          <ContentList
            as="ul"
            className="forums"
            label={t.chat.channels}
            layout={page.website?.site.hubs?.chat}
          >
            {forums.items.map((forum) => (
              <ForumCard key={forum.id} forum={forum} {...shared} />
            ))}
          </ContentList>
        ) : (
          <p className="sub">{t.chat.none}</p>
        )}
      </ForumFrame>
    </ForumMain>
  );
}
