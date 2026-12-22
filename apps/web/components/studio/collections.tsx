'use client';
import type { PostDraft } from '@/lib/types';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { FeatureOff } from './feature-off';
import { Shell } from './shell';

export function Collections({ posts }: { posts: PostDraft[] }) {
  const messages = useMessages().studio;
  const t = messages.collection;
  const { data, open } = useArea();
  const add = (
    <button type="button" className="btn" onClick={() => open({ kind: 'collection', posts })}>
      <Icon name="plus" size={18} />
      {t.add}
    </button>
  );
  return (
    <Shell view="collections" actions={data.collections.length ? add : undefined}>
      <FeatureOff feature="posts" />
      <section className="panel spill" aria-label={messages.collections}>
        {data.collections.length ? (
          <ul>
            {data.collections.map((item) => (
              <li className="post-row" key={item.id}>
                <button
                  type="button"
                  className="post-open"
                  onClick={() => open({ kind: 'collection', id: item.id, posts })}
                >
                  <span className="art">
                    <Icon name="collections" size={22} />
                  </span>
                  <span className="post-info">
                    <strong>{item.title}</strong>
                    <small>
                      {t.kindShort[item.kind]} · {t.count(item.post_ids.length)}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="nothing">
            <p>{t.none}</p>
            {add}
          </div>
        )}
      </section>
    </Shell>
  );
}
