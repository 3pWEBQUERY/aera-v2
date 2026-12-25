/** Bilder laufen immer über die eigene Adresse, auch auf der Domain eines Creators (img-src 'self'). */
export const imagePath = (image: { url: string }) => {
  const url = new URL(image.url);
  return url.pathname + url.search;
};
export const mediaPath = (id: string, variant = 'display') => `/v1/images/${id}/${variant}`;
/** `blur` ist nur in der Ansicht im Editor gesetzt, solange die Stärke noch nicht gespeichert ist. */
export const glassPath = ({ media_id, blur }: { media_id: string; blur?: string }) =>
  mediaPath(media_id, 'blur') + (blur ? `?blur=${blur}` : '');

/** Adresse ohne «https://», wie man sie weitersagt. */
export const hostOf = (url: string) => url.replace(/^https?:\/\//, '');
