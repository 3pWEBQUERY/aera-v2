import type { AlertDesign } from '@aera/core/alerts';

/** Ein Alert, wie er im Stream aussieht. Masse in `--u`, einem Hundertstel der Breite der Quelle. */
export function AlertCard({
  text,
  message,
  image,
  design,
  leaving,
}: {
  text: string;
  message: string | null;
  image: string | null;
  design: AlertDesign;
  leaving?: boolean;
}) {
  return (
    <div className={`alert-stage at-${design.position}`}>
      <div
        className={`alert-card${design.background ? '' : ' bare'}${leaving ? ' leaving' : ''}`}
        style={{ background: design.background ?? undefined, color: design.color }}
      >
        {image && <img src={image} alt="" />}
        <strong>{text}</strong>
        {message && <p>{message}</p>}
      </div>
    </div>
  );
}
