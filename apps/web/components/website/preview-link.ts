import type { MouseEvent } from 'react';

export const inEditor = (key: string) =>
  /^(page|anchor|hub|post|collection|board|thread|room|product|course|tier):/.test(key);

/** Normale Klicks bleiben in der Vorschau. Der echte Link bleibt z. B. für Cmd + Klick erhalten. */
export function previewLink(key: string, navigate?: (key: string) => void) {
  if (key.startsWith('url:') || (navigate && !inEditor(key)))
    return { target: '_blank', rel: 'noopener noreferrer' };
  if (!navigate) return {};
  return {
    'data-preview-key': key,
    onClick: (e: MouseEvent<HTMLAnchorElement>) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      navigate(key);
    },
  };
}
