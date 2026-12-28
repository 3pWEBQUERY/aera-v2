import type { LessonKind } from '@aera/core/courses';
export const AppleIcon = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
    <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
  </svg>
);
export const GoogleIcon = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);
export const KeyIcon = () => (
  <svg
    aria-hidden="true"
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="8" cy="15" r="4.5" />
    <path d="M11.3 11.7 20 3m-3.5 3.5 3 3M13.5 9.500l2 2" />
  </svg>
);

const icons = {
  automation: <path d="M13 3 5 13.5h6L10 21l9-11.5h-6.5z" />,
  bulb: (
    <>
      <path d="M9 17c0-3-4-3.7-4-8a7 7 0 0 1 14 0c0 4.3-4 5-4 8Z" />
      <path d="M10 21h4M12 17v-6m-2-2 2 2 2-2" />
    </>
  ),
  contrast: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" />
    </>
  ),
  streamer: (
    <>
      <rect x="2.5" y="6.5" width="19" height="12" rx="5" />
      <path d="M8 10.5v4m-2-2h4M15.5 11h.1m2 3h.1" />
    </>
  ),
  video: (
    <>
      <rect x="9" y="2.5" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0m-7 7v4m-3 0h6" />
    </>
  ),
  music: (
    <>
      <circle cx="7" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
      <path d="M10 18V6l11-2v12" />
    </>
  ),
  art: (
    <>
      <rect x="2.5" y="4" width="19" height="16" rx="3" />
      <circle cx="8" cy="9" r="1.6" />
      <path d="m4 19 9-8a2 2 0 0 1 3 0l5 5" />
    </>
  ),
  writing: (
    <>
      <path d="M6 3h8l4 4v14H6zM14 3v5h4M9.5 12h5m-5 4h5" />
    </>
  ),
  education: (
    <>
      <path d="M2 9l10-5 10 5-10 5zM6 11.5V17c3.5 2.6 8.5 2.6 12 0v-5.5" />
    </>
  ),
  community: (
    <>
      <path d="M12.5 8a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 1 1 7.5 0M2 20v-1a5 5 0 0 1 5-5h3.5a5 5 0 0 1 5 5v1M16 4.6a3.6 3.6 0 0 1 0 6.9M18 14.5a5 5 0 0 1 3.5 4.8V20" />
    </>
  ),
  posts: (
    <>
      <rect x="3" y="8" width="18" height="13" rx="2.4" />
      <path d="M6 4h12M10.5 12l4 2.5-4 2.5z" />
    </>
  ),
  memberships: (
    <>
      <path d="M20.4 4.9C18 2.7 14.6 3.8 12 6.4 9.4 3.8 6 2.7 3.6 4.9 1 7.4 1.9 11.5 4.3 14L12 21l7.7-7c2.4-2.5 3.3-6.6.7-9.1Z" />
    </>
  ),
  truck: (
    <>
      <path d="M5 17H2V5h12v12H9m5-9h4l4 5v4h-2m-4 0h-2" />
      <circle cx="7" cy="17" r="2" />
      <circle cx="18" cy="17" r="2" />
    </>
  ),
  shop: (
    <>
      <path d="M4.5 7.5h15L21 19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM8.5 10V6a3.5 3.5 0 0 1 7 0v4" />
    </>
  ),
  tips: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 7v10M9 9.800h4.500a1.7 1.7 0 0 1 0 3.400H9" />
    </>
  ),
  heart: (
    <path d="M12 20.5S3.5 15.6 3.5 9.3A4.7 4.7 0 0 1 12 6.6a4.7 4.7 0 0 1 8.5 2.7c0 6.3-8.5 11.2-8.5 11.2z" />
  ),
  gift: (
    <>
      <path d="M4.5 12v7.5a1.5 1.5 0 0 0 1.5 1.500h12a1.5 1.5 0 0 0 1.5-1.500V12M12 8v13" />
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M12 8S11 3 7.8 3a2.5 2.5 0 0 0 0 5H12m0 0s1-5 4.2-5a2.5 2.5 0 0 1 0 5H12" />
    </>
  ),
  inbox: (
    <>
      <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
      <path d="m3 6 8 6a1.7 1.7 0 0 0 2 0l8-6" />
    </>
  ),
  chat: <path d="M4 4.500h16v11.500h-8.500L7 20v-4H4zM8 8.500h8M8 12h5" />,
  stream_tools: (
    <>
      <path d="M7.5 7.5a6.4 6.4 0 0 0 0 9m9-9a6.4 6.4 0 0 1 0 9m-12-12a10.6 10.6 0 0 0 0 15m15-15a10.6 10.6 0 0 1 0 15M14.2 12a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 1 1 4.4 0" />
    </>
  ),
  ok: (
    <>
      <path d="m4.5 12 5 5 10-10" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  discover: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.500 8.500-2 5-5 2 2-5z" />
    </>
  ),
  home: (
    <>
      <rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.5" />
      <rect x="14" y="3.5" width="6.5" height="6.5" rx="1.5" />
      <rect x="3.5" y="14" width="6.5" height="6.5" rx="1.5" />
      <rect x="14" y="14" width="6.5" height="6.5" rx="1.5" />
    </>
  ),
  settings: (
    <>
      <path d="M9.7 3.3 10 2.500h4l.5 2.100 2.300 1.300 2.100-.6 2 3.400-1.500 1.600v3.300l1.500 1.700-2 3.400-2.100-.6-2.300 1.300-.5 2.100h-4l-.5-2.100-2.300-1.300-2.100.6-2-3.400 1.500-1.700v-3.300L3.100 8.700l2-3.400 2.100.6 2.300-1.300z" />
      <circle cx="12" cy="12" r="3.4" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="7.5" />
      <path d="m16 16 5 5" />
    </>
  ),
  bell: <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.500 2h-15zM10 21h4" />,
  receipt: <path d="M6 3.500h12v17l-3-2-3 2-3-2-3 2zM9 8.500h6M9 12.500h6" />,
  library: <path d="M5 4v16M10 4v16M14.5 5l4.5 15" />,
  bookmark: <path d="M6.500 4h11v16L12 15.800 6.500 20z" />,
  collections: <path d="M4 8.500h16V20H4zM6.500 5.500h11M9 2.500h6" />,
  pause: <path d="M8.500 5v14M15.500 5v14" strokeWidth="3.4" />,
  film: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M10.200 9v6l5-3z" />
    </>
  ),
  expand: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  crop: <path d="M6 3v13a2 2 0 0 0 2 2h13M3 6h13a2 2 0 0 1 2 2v13" />,
  minus: <path d="M5 12h14" />,
  shrink: <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />,
  rewind: <path d="M5 4v4.500h4.500M5.200 8.300a8.500 8.500 0 1 1-1.600 5.700" strokeWidth="1.5" />,
  forward: <path d="M19 4v4.500h-4.500M18.800 8.300a8.500 8.500 0 1 0 1.600 5.700" strokeWidth="1.5" />,
  volume: (
    <path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18.200 6.500a8 8 0 0 1 0 11" />
  ),
  muted: <path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5m0-5-5 5" />,
  play: <path d="M7 4.500v15l12-7.500z" />,
  download: <path d="M12 3.500v12m-5-5 5 5 5-5M4.500 20.500h15" />,
  file: <path d="M6 2.500h8l5 5v14H6zM13.500 3v5H19" />,
  poll: <path d="M5 20v-7M12 20V4M19 20v-11" strokeWidth="2.6" />,
  dots: <path d="M5 12h.1M12 12h.1M19 12h.1" strokeWidth="3.2" />,
  more: <path d="M4 6h16M4 12h16M4 18h16" />,
  upload: (
    <>
      <path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5" />
      <path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" />
    </>
  ),
  external: <path d="M6 18 18 6M6.500 6H18v11.500" />,
  left: <path d="m15 5-7 7 7 7" />,
  right: <path d="m9 5 7 7-7 7" />,
  star: (
    <path d="m12 2.7 2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.72l-5.88 3.09 1.12-6.55-4.76-4.64 6.58-.96z" />
  ),
  pin: <path d="M9 3h6l-1 6 4 4H6l4-4zM12 13v8" />,
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </>
  ),
  archive: <path d="M3 4h18v5H3zM5 9v11h14V9M10 13h4" />,
  plus: (
    <>
      <path d="M5 12h14M12 5v14" />
    </>
  ),
  bold: (
    <path
      d="M7 4.500h6a3.700 3.700 0 0 1 0 7.400H7zM7 11.900h7a3.800 3.800 0 0 1 0 7.600H7z"
      strokeWidth="2.4"
    />
  ),
  italic: <path d="M10 4.500h8M6 19.500h8M14.500 4.500l-5 15" />,
  strike: (
    <path d="M4 12h16M16.500 7.500c-.5-2-2.200-3-4.500-3-2.600 0-4.500 1.300-4.500 3.500 0 1 .4 1.700 1 2.300M7 16c.5 2.200 2.400 3.500 5 3.500 2.700 0 4.700-1.300 4.700-3.700 0-.6-.1-1.100-.4-1.600" />
  ),
  heading: <path d="M5 4.500v15M17 4.500v15M5 12h12" strokeWidth="2.4" />,
  subheading: <path d="M6.500 8v11.500M16 8v11.500M6.500 13.700H16" />,
  bullets: (
    <>
      <path d="M9.500 6H20M9.500 12H20M9.500 18H20" />
      <path d="M4.500 6h.1M4.500 12h.1M4.500 18h.1" strokeWidth="3.2" />
    </>
  ),
  numbers: (
    <path d="M10.500 6H20M10.500 12H20M10.500 18H20M3.500 5 5 4v5M3.500 14.500c.3-.8 2.500-1 2.500.4 0 1.200-2.500 2-2.500 3.600H6" />
  ),
  quote: <path d="M10 7c-3 .5-5 2.500-5 6v4h5v-5H6.500M19 7c-3 .5-5 2.500-5 6v4h5v-5h-3.500" />,
  undo: <path d="M8 5 4 9l4 4M4.500 9H14a5.500 5.500 0 0 1 0 11h-4" />,
  redo: <path d="m16 5 4 4-4 4M19.500 9H10a5.500 5.500 0 0 0 0 11h4" />,
  up: <path d="m6 15 6-6 6 6" />,
  sidebar: (
    <>
      <rect x="3" y="4.500" width="18" height="15" rx="2.500" />
      <path d="M9 4.500v15" />
    </>
  ),
  down: <path d="m6 9 6 6 6-6" />,
  back: <path d="M19 12H5m6-6-6 6 6 6" />,
  signOut: <path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5m5.5-13 5 5-5 5M20 12H9" />,
  forth: <path d="M5 12h14m-6-6 6 6-6 6" />,
  close: <path d="M5.5 5.500l13 13M18.5 5.500l-13 13" />,
  trash: <path d="M4 6.500h16M9.5 6V4h5v2M6.5 6.5 7.5 20h9l1-13.500M10 10.500v6m4-6v6" />,
  edit: <path d="M4 20l1-4.500L16.5 4a2 2 0 0 1 2.800 0l.7.7a2 2 0 0 1 0 2.800L8.5 19z" />,
  palette: (
    <>
      <path d="M12 2.5a9.5 9.5 0 1 0 0 19c1.8 0 2.6-1.7 1.7-3.2C12.6 16.5 13.5 15 15.5 15H18c2.2 0 3.5-1.6 3.5-4C21.5 6.3 17 2.5 12 2.5Z" />
      <path strokeWidth="2.8" d="M6.5 12h.01M9 7.5h.01M14 6.8h.01M17.5 10h.01" />
    </>
  ),
  link: (
    <path d="M10 14a4 4 0 0 0 5.700 0l3.300-3.300a4 4 0 0 0-5.700-5.700L12 6.300M14 10a4 4 0 0 0-5.700 0L5 13.300A4 4 0 0 0 10.700 19l1.300-1.300" />
  ),
  lock: (
    <>
      <rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5" />
      <path d="M8 10.500V7.500a4 4 0 0 1 8 0v3" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15.5" r="4.5" />
      <path d="m11.300 12.200 8.200-8.200M16 7.500l3 3" />
    </>
  ),
  grip: <path d="M9 5.500h.1M15 5.500h.1M9 12h.1M15 12h.1M9 18.500h.1M15 18.500h.1" strokeWidth="2.6" />,
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2.5" />
      <path d="M3 10h18M8 2.500V7m8-4.500V7" />
    </>
  ),
  smile: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 14.500c1 1.500 2.400 2.200 4 2.200s3-.7 4-2.200" />
      <path d="M9 9.500h.1M15 9.500h.1" strokeWidth="2.8" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.500" />
      <path d="M12 7.800h.1" strokeWidth="2.8" />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  device: (
    <>
      <rect x="4" y="4.5" width="16" height="11.5" rx="2" />
      <path d="M2 19.5h20" />
    </>
  ),
  card: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M3 10h18M7 15h3" />
    </>
  ),
  shield: (
    <>
      <path d="M12 2.500l8 3v6c0 5-3.300 8.400-8 10-4.700-1.600-8-5-8-10v-6zM8.500 12l2.500 2.500 4.500-5" />
    </>
  ),
  page: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M3 9h18M6.500 6.500h.1M9.500 6.500h.1" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c3 2.700 4 5.700 4 9s-1 6.300-4 9c-3-2.700-4-5.700-4-9s1-6.300 4-9z" />
    </>
  ),
  text: <path d="M5 6.500V5h14v1.500M12 5v14M9.500 19h5" />,
  code: (
    <>
      <path d="m8 7-5 5 5 5m8-10 5 5-5 5M14 4l-4 16" />
    </>
  ),
  at: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M16 8v5.500a2.500 2.500 0 0 0 5 0V12a9 9 0 1 0-3.500 7.100" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.500 9.500a2.500 2.500 0 1 1 3.700 2.200c-.8.5-1.200 1-1.200 1.800" />
      <path d="M12 16.500h.1" strokeWidth="2.8" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M12 12h.1" strokeWidth="2.6" />
    </>
  ),
  percent: <path d="M6 18 18 6M7.500 7.500h.1M16.500 16.500h.1" strokeWidth="2.4" />,
  phone: (
    <path d="M6 3h3l1.500 5-2 1.500a12 12 0 0 0 6 6l1.500-2 5 1.500v3a2.500 2.500 0 0 1-2.700 2.500C10.500 20 4 13.500 3.500 5.700A2.500 2.500 0 0 1 6 3z" />
  ),
  comment: (
    <path d="M12 3.800a8.200 8.200 0 1 0 3.700 15.500l4.500 1.200-1.300-4.200A8.200 8.200 0 0 0 12 3.800z" />
  ),
  repeat: <path d="m2 10 3.5-4 3.5 4m-3.5-4v9a3 3 0 0 0 3 3H13m9-4-3.5 4-3.5-4m3.5 4V9a3 3 0 0 0-3-3H11" />,
  share: <path d="M12 15V3.500m-4 4 4-4 4 4M6 11.500H5V21h14v-9.500h-1" />,
  picture: (
    <>
      <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
      <circle cx="8.500" cy="9.500" r="1.500" />
      <path d="m4 17.500 5-4.500 3 2.500 4-4 5 4.500" />
    </>
  ),
  camera: (
    <>
      <rect x="2.5" y="6" width="13" height="12" rx="2.5" />
      <path d="m15.500 10.500 6-3v9l-6-3" />
    </>
  ),
  cameraOff: (
    <path d="M3 3l18 18M6.500 6H13a2.500 2.500 0 0 1 2.500 2.500v2l6-3v9l-3-1.500M15.400 16a2.500 2.500 0 0 1-2.400 2H5a2.500 2.500 0 0 1-2.500-2.500v-7c0-.7.300-1.300.700-1.700" />
  ),
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3" />
    </>
  ),
  micOff: (
    <path d="M3 3l18 18M9 9v2a3 3 0 0 0 4.500 2.600M15 11V6a3 3 0 0 0-5.700-1.300M5.500 11.500a6.500 6.500 0 0 0 10 5.500M18.500 11.500c0 .900-.200 1.800-.500 2.600M12 18v3" />
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 6.5V12l3.5 2" />
    </>
  ),
};
export type IconName = keyof typeof icons;

export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) => (
  <svg
    aria-hidden="true"
    className="icon"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {icons[name]}
  </svg>
);

/** Je Art einer Lektion. */
export const LESSON_ICONS = {
  video: 'film',
  text: 'text',
  file: 'file',
  quiz: 'help',
} as const satisfies Record<LessonKind, IconName>;
