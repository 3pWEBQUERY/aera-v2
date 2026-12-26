/** Im Menü bleibt der Linkname unverändert. Die Überschrift liest den Status mit vor. */
export function BetaBadge({ decorative = false }: { decorative?: boolean }) {
  return (
    <svg
      className="beta-badge"
      viewBox="0 0 54 20"
      width="54"
      height="20"
      role="img"
      aria-label="Beta"
      aria-hidden={decorative || undefined}
    >
      <rect x=".5" y=".5" width="53" height="19" rx="5.5" />
      <g fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" strokeLinecap="round">
        <path d="M8.75 4.75h4M9.28 4.85v3.48L5.97 13.3c-.59.9-.04 1.95 1.04 1.95h7.48c1.08 0 1.63-1.05 1.04-1.95l-3.31-4.97V4.85" />
        <path d="M7.48 11.15c1-.43 1.99-.44 3.26.04 1.08.41 2.18.51 3.21.09" />
      </g>
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M19.75 6h3.57c1.67 0 2.54.81 2.54 2.11 0 .83-.44 1.44-1.13 1.71.92.25 1.46.96 1.46 1.91 0 1.39-1.03 2.27-2.73 2.27h-3.71zm1.69 1.42v1.81h1.72c.69 0 1.05-.36 1.05-.93 0-.56-.39-.88-1.08-.88zm0 3.15v2h1.89c.74 0 1.15-.37 1.15-1s-.44-1-1.18-1zM27.56 6h5.71v1.48h-4.01v1.74h3.66v1.45h-3.66v1.85h4.06V14h-5.76zM34.31 6h6.58v1.5h-2.43V14h-1.72V7.5h-2.43zM43.71 6h2.06l3.01 8h-1.84l-.57-1.63h-3.33L42.47 14h-1.79zm-.17 4.97h2.34L44.71 7.6z"
      />
    </svg>
  );
}
