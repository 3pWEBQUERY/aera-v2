import Link from 'next/link';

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
