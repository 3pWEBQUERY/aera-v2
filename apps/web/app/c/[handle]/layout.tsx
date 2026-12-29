import type { ReactNode } from 'react';
import { fanWorkspace } from '@/components/fan-links';
import { ProfileProvider } from '@/components/profile-rail';
import { webOrigin } from '@/lib/config';
import { imagePath } from '@/lib/images';
import { getMessages, getUser, serverApi } from '@/lib/server';

/** Nur der öffentliche Seitenrahmen nutzt die Navigation, nie eine Studio- oder Heftvorschau. */
export default async function CreatorLayout({ children }: { children: ReactNode }) {
  const user = await getUser();
  if (!user || user.mfa_required) return children;
  const [messages, football] = await Promise.all([
    getMessages(),
    serverApi<{ enabled: boolean }>('/fm/index?status=1', 'null'),
  ]);
  return (
    <ProfileProvider
      member={{
        origin: webOrigin(),
        name: user.display_name || messages.library.account,
        avatar: user.avatar && imagePath(user.avatar),
        workspace: fanWorkspace(user, messages),
        football: !!football?.enabled,
      }}
    >
      {children}
    </ProfileProvider>
  );
}
