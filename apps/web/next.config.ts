import { existsSync } from 'node:fs';
import type { NextConfig } from 'next';

if (process.env.NODE_ENV !== 'production' && existsSync('../../.env')) process.loadEnvFile('../../.env');

const config: NextConfig = {
  transpilePackages: ['@aera/core'],
  poweredByHeader: false,
  // Seiten der Creator in der Entwicklung: name.localhost:3000.
  allowedDevOrigins: ['*.localhost'],
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ...(process.env.NODE_ENV === 'production'
          ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }]
          : []),
      ],
    },
    // Die Bilder der Pakete ändern sich nie, siehe packages/core/src/avatar-packs.ts.
    {
      source: '/avatare/:path*',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
    },
    // Nur der Video-Raum darf Kamera und Mikrofon benutzen (D-7).
    {
      source: '/calls/:id/raum',
      headers: [{ key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' }],
    },
  ],
};
export default config;
