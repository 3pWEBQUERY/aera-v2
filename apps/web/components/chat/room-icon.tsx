import { ForumSymbol } from '../forum/symbol';
import { Icon } from '../icons';

// Die Sprechblase ist im Chat der Standard, daher bekommt die Gruppe hier eine eigene Kennung.
export const groupIcon = 'ov:community';

/** Alte Emojis und frei eingegebene Symbole bleiben wie beim Forum erhalten. */
export function RoomIcon({ icon, size = 20 }: { icon?: string | null; size?: number }) {
  if (!icon) return <Icon name="chat" size={size} />;
  if (icon === groupIcon) return <Icon name="community" size={size} />;
  return <ForumSymbol value={icon} size={size} />;
}
