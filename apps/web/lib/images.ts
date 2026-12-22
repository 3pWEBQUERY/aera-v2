/** Bilder laufen immer über die eigene Adresse, auch auf der Domain eines Creators (img-src 'self'). */
export const imagePath = (image: { url: string }) => new URL(image.url).pathname;
export const mediaPath = (id: string, variant = 'display') => `/v1/images/${id}/${variant}`;
