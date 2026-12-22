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
    <path d="M11.3 11.7 20 3m-3.5 3.5 3 3M13.500 9.500l2 2" />
  </svg>
);

const icons = {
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
  inbox: (
    <>
      <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
      <path d="m3 6 8 6a1.7 1.7 0 0 0 2 0l8-6" />
    </>
  ),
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
  plus: (
    <>
      <path d="M5 12h14M12 5v14" />
    </>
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
