import 'server-only';
import type { Locale } from '@/messages';

export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);

/** Seite, die ohne Verbindung funktioniert: alles in einer Datei, ohne Skripte. Der Service Worker bewahrt sie auf. */
export const offlinePage = (locale: Locale, title: string, body: string) =>
  new Response(
    `<!doctype html>
<html lang="${locale === 'de' ? 'de-CH' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
:root { color-scheme: light dark; --text: light-dark(#0f1115, #f3f4f6); --sub: light-dark(#626875, #9ca1ad); --line: light-dark(#d3d7df, #3b3f49); }
body { margin: 0; background: light-dark(#fff, #17191d); color: var(--text); font: 400 17px/1.6 'Helvetica Neue', Arial, sans-serif; }
main { max-width: 640px; margin: 0 auto; padding: 56px 20px; }
h1 { margin: 0 0 12px; font-size: 28px; line-height: 1.2; letter-spacing: -0.02em; }
p { margin: 0 0 20px; }
.sub { color: var(--sub); font-size: 15px; }
.btn { display: inline-block; padding: 9px 16px; border: 1px solid var(--line); border-radius: 10px; color: inherit; text-decoration: none; }
</style>
</head>
<body><main id="inhalt">${body}</main></body>
</html>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
  );
