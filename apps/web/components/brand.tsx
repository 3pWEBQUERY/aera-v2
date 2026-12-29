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

function Logo() {
  return (
    <>
      <span className="bars" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      <span>Ovateo</span>
    </>
  );
}

export const Brand = ({ href = '/' }: { href?: string }) => (
  <Link className="brand" href={href} data-tip="Ovateo">
    <Logo />
  </Link>
);

/** Im Vollbild bleibt das Logo dekorativ, damit der Dialog nur seinen Titel vorliest. */
export function DialogTitle({
  title,
  id,
  showBrand = true,
}: {
  title: string;
  id?: string;
  showBrand?: boolean;
}) {
  return (
    <div className="dialog-title">
      {showBrand && (
        <span className="brand" aria-hidden="true">
          <Logo />
        </span>
      )}
      <h2 id={id}>{title}</h2>
    </div>
  );
}
