import { existsSync } from 'node:fs';
import type { NextConfig } from 'next';

if (process.env.NODE_ENV !== 'production' && existsSync('../../.env')) process.loadEnvFile('../../.env');

const config: NextConfig = {
  transpilePackages: ['@aera/core'],
  poweredByHeader: false,
  // Seiten der Creator in der Entwicklung: name.localhost:3000.
  allowedDevOrigins: ['*.localhost'],
  redirects: async () => [
    { source: '/studio/football-manager', destination: '/studio/vereinsheft', permanent: true },
  ],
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
    // Der Sprachassistent startet nur auf ausdrücklichen Wunsch. Kein Zugriff für fremde Frames.
    {
      source: '/:path*',
      has: [{ type: 'cookie', key: 'session' }],
      headers: [{ key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=()' }],
    },
    // Nur die Video-Räume dürfen zusätzlich die Kamera benutzen (D-7, D-8).
    {
      source: '/calls/:path*/raum',
      headers: [{ key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' }],
    },
  ],
};
export default config;
