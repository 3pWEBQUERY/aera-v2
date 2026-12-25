import type { Metadata } from 'next';
import Link from 'next/link';
import { legalDe } from '@/legal/de';
import { legalEn } from '@/legal/en';
import { LEGAL_PAGES, type LegalBlock, type LegalPage, type Operator } from '@/legal/types';
import { webOrigin } from '@/lib/config';
import { getLocale } from '@/lib/server';
import { Brand } from './brand';
import { LanguageSwitch } from './i18n';

/** Name und Adresse gelten wie in der Kasse. */
const operator = (): Operator => ({
  name: process.env.LEGAL_NAME || undefined,
  address: process.env.LEGAL_ADDRESS || undefined,
  email: process.env.SUPPORT_EMAIL || 'support@ovateo.com',
  site: webOrigin(),
});

const legal = {
  de: legalDe,
  en: legalEn,
  fr: (value: Operator) => import('@/legal/fr').then(({ legalFr }) => legalFr(value)),
  it: (value: Operator) => import('@/legal/it').then(({ legalIt }) => legalIt(value)),
  es: (value: Operator) => import('@/legal/es').then(({ legalEs }) => legalEs(value)),
  nl: (value: Operator) => import('@/legal/nl').then(({ legalNl }) => legalNl(value)),
  pt: (value: Operator) => import('@/legal/pt').then(({ legalPt }) => legalPt(value)),
};
const texts = async () => legal[await getLocale()](operator());

/** Setzt [Text](Adresse) als Link. */
const Text = ({ children }: { children: string }) =>
  children.split(/(\[[^\]]+\]\([^)]+\))/).map((part, i) => {
    const [, label, href] = part.match(/^\[(.+)\]\((.+)\)$/) ?? [];
    if (!label || !href) return part;
    return href.startsWith('/') ? (
      <Link key={i} href={href}>
        {label}
      </Link>
    ) : (
      <a key={i} href={href}>
        {label}
      </a>
    );
  });

function Block({ block }: { block: LegalBlock }) {
  if (typeof block === 'string')
    return (
      <p>
        <Text>{block}</Text>
      </p>
    );
  if ('list' in block)
    return (
      <ul>
        {block.list.map((item) => (
          <li key={item}>
            <Text>{item}</Text>
          </li>
        ))}
      </ul>
    );
  const [head, ...rows] = block.table;
  return (
    <table>
      <thead>
        <tr>
          {head!.map((cell) => (
            <th key={cell} scope="col">
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, value]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const legalMetadata = (page: LegalPage) => async (): Promise<Metadata> => ({
  title: (await texts()).pages[page].title,
});

/** Eine der vier Rechtsseiten. Der Hinweis «Entwurf» bleibt, bis die Texte rechtlich geprüft sind. */
export async function Legal({ page }: { page: LegalPage }) {
  const t = await texts();
  const { title, lead, sections } = t.pages[page];
  return (
    <>
      <header className="mast">
        <Brand />
        <LanguageSwitch />
      </header>
      <main id="inhalt" className="column legal">
        <h1>{title}</h1>
        <p className="lead">{lead}</p>
        <p className="notice">{t.draft}</p>
        {sections.map((section) => (
          <section key={section.title}>
            <h2>{section.title}</h2>
            {section.body.map((block, i) => (
              <Block key={i} block={block} />
            ))}
          </section>
        ))}
        <p className="sub">{t.updated}</p>
        <nav aria-label={t.others}>
          {LEGAL_PAGES.filter((other) => other !== page).map((other) => (
            <Link key={other} href={`/${other}`}>
              {t.names[other]}
            </Link>
          ))}
        </nav>
      </main>
    </>
  );
}
