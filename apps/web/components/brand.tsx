import Link from 'next/link';

export function PlatformBadge({ label, href }: { label: string; href?: string }) {
  const [before, after] = label.split('Ovateo');
  const content = (
    <>
      {before}
      {after !== undefined && <span className="ovateo-word">Ovateo</span>}
      {after}
    </>
  );
  return href ? (
    <a className="cp-badge" href={href}>
      {content}
    </a>
  ) : (
    <span className="cp-badge">{content}</span>
  );
}

export const Brand = () => (
  <Link className="brand" href="/">
    <span className="bars" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
    <span>Ovateo</span>
  </Link>
);
