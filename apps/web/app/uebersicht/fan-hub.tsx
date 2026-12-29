import type { FanHub } from '@aera/core/fan-hub';
import { linkPageUrl } from '@aera/core/link-page';
import { creatorUrl } from '@aera/core/page';
import { formatLocale } from '@aera/core/translation';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { shipmentLabels } from '@/components/shop/shipment-labels';
import { helpOrigin, linkOrigin, webOrigin } from '@/lib/config';
import type { Locale, Messages } from '@/messages';
import { fanHubMessages } from '@/messages/fan-hub';
import css from './fan-hub.module.css';

function Section({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  return (
    <section className={css.section}>
      <h3>
        <Icon name={icon} size={18} />
        {title}
      </h3>
      <ul>{children}</ul>
    </section>
  );
}

function Entry({
  title,
  detail,
  href,
  children,
}: {
  title: string;
  detail: string;
  href: string;
  children?: ReactNode;
}) {
  const content = (
    <>
      <span>
        <strong>{title}</strong>
        <small>{detail}</small>
        {children}
      </span>
      <Icon name="right" size={16} />
    </>
  );
  return (
    <li>
      {href.startsWith('/') ? (
        <Link prefetch={false} href={href}>
          {content}
        </Link>
      ) : (
        <a href={href} referrerPolicy="no-referrer">
          {content}
        </a>
      )}
    </li>
  );
}

export function PersonalHub({
  data,
  messages,
  locale,
  timeZone,
}: {
  data: FanHub | null;
  messages: Messages;
  locale: Locale;
  timeZone: string;
}) {
  const t = fanHubMessages[locale];
  const { library, help } = messages;
  const localeTag = formatLocale(locale);
  const date = new Intl.DateTimeFormat(localeTag, { dateStyle: 'medium', timeZone });
  const day = new Intl.DateTimeFormat(localeTag, { dateStyle: 'medium', timeZone: 'UTC' });
  const event = new Intl.DateTimeFormat(localeTag, { dateStyle: 'medium', timeStyle: 'short', timeZone });
  const stage = shipmentLabels(messages.shop);
  const creator = (handle: string) => creatorUrl(webOrigin(), handle);

  return (
    <section className={css.hub} aria-labelledby="fan-hub">
      <div className={css.heading}>
        <h2 id="fan-hub">{t.title}</h2>
        <Link href="/fan-pass" className={css.pass}>
          <Icon name="card" size={20} />
          <span>{help.articles['fan-pass'].action}</span>
          {data && (data.pass.saved > 0 || data.pass.rewards > 0) && (
            <small>
              {t.saved} {data.pass.saved} · {t.rewards} {data.pass.rewards}
            </small>
          )}
          <Icon name="right" size={16} />
        </Link>
      </div>
      {data ? (
        <div className={css.grid}>
          {data.live.length > 0 && (
            <Section title={t.live} icon="play">
              {data.live.map((item) => (
                <Entry key={item.id} href={item.url} title={item.title} detail={item.creator} />
              ))}
            </Section>
          )}
          {data.courses.length > 0 && (
            <Section title={t.resume} icon="education">
              {data.courses.map((item) => (
                <Entry
                  key={item.id}
                  href={`/bibliothek/kurs/${item.id}`}
                  title={item.title}
                  detail={`${item.creator} · ${library.lessons(item.done, item.lessons)}`}
                >
                  <progress max={item.lessons} value={item.done} aria-label={item.title} />
                </Entry>
              ))}
            </Section>
          )}
          {data.appointments.length > 0 && (
            <Section title={t.next} icon="camera">
              {data.appointments.map((item) => (
                <Entry
                  key={item.id}
                  href={`/calls/${item.kind === 'group' ? 'gruppe/' : ''}${item.id}`}
                  title={item.title}
                  detail={`${event.format(new Date(item.starts_at))} · ${item.creator}`}
                />
              ))}
            </Section>
          )}
          {data.exclusive.length > 0 && (
            <Section title={t.exclusive} icon="lock">
              {data.exclusive.map((item) => (
                <Entry
                  key={item.id}
                  href={`${creator(item.handle)}/beitrag/${item.slug}`}
                  title={item.title}
                  detail={`${item.creator} · ${date.format(new Date(item.published_at))}`}
                />
              ))}
            </Section>
          )}
          {data.orders.length > 0 && (
            <Section title={t.orders} icon="shop">
              {data.orders.map((item) => (
                <Entry
                  key={item.id}
                  href={`/bestellungen${item.before ? '?vor=' + item.before : ''}#${item.id}`}
                  title={item.title || item.creator}
                  detail={`${item.creator} · ${date.format(new Date(item.created_at))} · ${item.pickup && item.status === 'ready' ? messages.shop.readyForPickup : stage[item.status]}`}
                />
              ))}
            </Section>
          )}
          {data.memberships.length > 0 && (
            <Section title={t.benefits} icon="gift">
              {data.memberships.map((item) => (
                <Entry
                  key={item.id}
                  href={`/bibliothek?creator=${encodeURIComponent(item.handle)}`}
                  title={`${item.creator} · ${item.title}`}
                  detail={item.benefits.join(' · ') || library.library}
                >
                  {item.ends_at && (
                    <small>
                      {t.until} {date.format(new Date(item.ends_at))}
                    </small>
                  )}
                </Entry>
              ))}
            </Section>
          )}
          {data.announcements.length > 0 && (
            <Section title={t.announced} icon="calendar">
              {data.announcements.map((item) => (
                <Entry
                  key={item.id}
                  href={linkPageUrl(linkOrigin(), item.handle, creator(item.handle), item.slug)}
                  title={item.title}
                  detail={`${day.format(new Date(item.date))} · ${item.creator}`}
                />
              ))}
            </Section>
          )}
        </div>
      ) : (
        <p role="status" className="sub">
          {t.missing}
        </p>
      )}
      <div className={css.tools}>
        <Link prefetch={false} href="/bibliothek">
          {library.library}
        </Link>
        <Link prefetch={false} href="/calls">
          {library.calls}
        </Link>
        <Link prefetch={false} href="/bestellungen">
          {messages.studio.orders}
        </Link>
        <Link prefetch={false} href="/mitgliedschaften">
          {library.memberships}
        </Link>
      </div>
      <details className={css.help}>
        <summary>{t.help}</summary>
        <p>{t.check}</p>
        <div className={css.tools}>
          <Link prefetch={false} href="/kaeufe">
            {library.purchases}
          </Link>
          <a href={helpOrigin() + '/artikel/kauf-finden'}>{help.articles['kauf-finden'].title}</a>
          <a href={helpOrigin() + '/artikel/gesperrt'}>{help.articles.gesperrt.title}</a>
          <a href={helpOrigin() + '/#kontakt'}>{help.contact}</a>
        </div>
      </details>
    </section>
  );
}
